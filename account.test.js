const request = require('supertest');
const { app } = require('./server');
const { User, Account } = require('./models');
const { setupTestDatabase, teardownTestDatabase } = require('./test-setup');
const { createTestUsers, createTestAccount, retryOperation, waitForDatabase } = require('./test-helpers');

describe('Account Routes', () => {
  let server;
  let testUsers;

  beforeAll(async () => {
    console.log('🔄 Setting up account tests...');
    await setupTestDatabase();
    server = app.listen(0);
    
    // Create test users
    testUsers = await createTestUsers(app);
    
    console.log('✅ Account test setup complete');
  }, 30000);

  afterAll(async () => {
    console.log('🔄 Tearing down account tests...');
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
      });
    }
    await teardownTestDatabase();
    console.log('✅ Account tests torn down');
  }, 30000);

  beforeEach(async () => {
    // Clean up before each test
    await Account.deleteMany({});
    await waitForDatabase(100);
  }, 10000);

  afterEach(async () => {
    // Clean up after each test
    await Account.deleteMany({});
  }, 10000);

  describe('POST /accounts', () => {
    it('should create a savings account successfully', async () => {
      const accountData = {
        type: 'savings',
        openingBalance: 1000
      };

      const response = await retryOperation(async () => {
        return await request(app)
          .post('/accounts')
          .set('Authorization', `Bearer ${testUsers.client.token}`)
          .send(accountData)
          .expect(201);
      });

      expect(response.body.status).toBe(201);
      expect(response.body.data).toHaveProperty('accountNumber');
      expect(response.body.data.firstName).toBe('Client');
      expect(response.body.data.lastName).toBe('User');
      expect(response.body.data.email).toBe('client@example.com');
      expect(response.body.data.type).toBe('savings');
      expect(response.body.data.openingBalance).toBe(1000);

      // Verify account is saved in database
      const account = await Account.findOne({ accountNumber: response.body.data.accountNumber });
      expect(account).toBeTruthy();
      expect(account.type).toBe('savings');
      expect(account.balance).toBe(1000);
    });

    it('should create a current account with zero balance', async () => {
      const accountData = {
        type: 'current'
      };

      const response = await retryOperation(async () => {
        return await request(app)
          .post('/accounts')
          .set('Authorization', `Bearer ${testUsers.client.token}`)
          .send(accountData)
          .expect(201);
      });

      expect(response.body.status).toBe(201);
      expect(response.body.data).toHaveProperty('accountNumber');
      expect(response.body.data.type).toBe('current');
      expect(response.body.data.openingBalance).toBe(0);

      // Verify account is saved in database
      const account = await Account.findOne({ accountNumber: response.body.data.accountNumber });
      expect(account).toBeTruthy();
      expect(account.type).toBe('current');
      expect(account.balance).toBe(0);
    });

    it('should require authentication', async () => {
      const accountData = {
        type: 'savings',
        openingBalance: 1000
      };

      const response = await request(app)
        .post('/accounts')
        .send(accountData)
        .expect(401);

      expect(response.body.status).toBe(401);
      expect(response.body.error).toBe('Access token required');
    });

    it('should validate account type', async () => {
      const accountData = {
        type: 'invalid',
        openingBalance: 1000
      };

      const response = await request(app)
        .post('/accounts')
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .send(accountData)
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toContain('"type" must be one of [savings, current]');
    });

    it('should validate opening balance is not negative', async () => {
      const accountData = {
        type: 'savings',
        openingBalance: -100
      };

      const response = await request(app)
        .post('/accounts')
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .send(accountData)
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toContain('"openingBalance" must be greater than or equal to 0');
    });
  });

  describe('GET /accounts/:accountNumber', () => {
    let testAccount;

    beforeEach(async () => {
      testAccount = await createTestAccount(testUsers.client.userId, 1500, 'savings');
    });

    it('should get account details for account owner', async () => {
      const response = await request(app)
        .get(`/accounts/${testAccount.accountNumber}`)
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(response.body.data.accountNumber).toBe(testAccount.accountNumber);
      expect(response.body.data.ownerEmail).toBe('client@example.com');
      expect(response.body.data.type).toBe('savings');
      expect(response.body.data.balance).toBe(1500);
      expect(response.body.data.status).toBe('active');
    });

    it('should allow staff to view any account', async () => {
      const response = await request(app)
        .get(`/accounts/${testAccount.accountNumber}`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(response.body.data.accountNumber).toBe(testAccount.accountNumber);
    });

    it('should deny access to non-owner client', async () => {
      // Create another client
      const anotherClientResponse = await request(app)
        .post('/auth/signup')
        .send({
          email: 'another@example.com',
          firstName: 'Another',
          lastName: 'Client',
          password: 'password123',
          type: 'client'
        });

      const response = await request(app)
        .get(`/accounts/${testAccount.accountNumber}`)
        .set('Authorization', `Bearer ${anotherClientResponse.body.data.token}`)
        .expect(403);

      expect(response.body.status).toBe(403);
      expect(response.body.error).toBe('Access denied');
    });

    it('should return 404 for non-existent account', async () => {
      const response = await request(app)
        .get('/accounts/9999999999')
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .expect(404);

      expect(response.body.status).toBe(404);
      expect(response.body.error).toBe('Account not found');
    });
  });

  describe('PATCH /accounts/:accountNumber', () => {
    let testAccount;

    beforeEach(async () => {
      testAccount = await createTestAccount(testUsers.client.userId, 1500, 'savings');
    });

    it('should allow staff to activate account', async () => {
      const response = await request(app)
        .patch(`/accounts/${testAccount.accountNumber}`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .send({ status: 'active' })
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(response.body.data.accountNumber).toBe(testAccount.accountNumber);
      expect(response.body.data.status).toBe('active');
    });

    it('should allow staff to make account dormant', async () => {
      const response = await request(app)
        .patch(`/accounts/${testAccount.accountNumber}`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .send({ status: 'dormant' })
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(response.body.data.status).toBe('dormant');
    });

    it('should deny access to clients', async () => {
      const response = await request(app)
        .patch(`/accounts/${testAccount.accountNumber}`)
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .send({ status: 'dormant' })
        .expect(403);

      expect(response.body.status).toBe(403);
      expect(response.body.error).toBe('Access denied. Staff privileges required.');
    });

    it('should validate status values', async () => {
      const response = await request(app)
        .patch(`/accounts/${testAccount.accountNumber}`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .send({ status: 'invalid' })
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toBe('Status must be either "active" or "dormant"');
    });
  });

  describe('DELETE /accounts/:accountNumber', () => {
    let testAccount;

    beforeEach(async () => {
      testAccount = await createTestAccount(testUsers.client.userId, 1500, 'savings');
    });

    it('should allow admin to delete account', async () => {
      const response = await request(app)
        .delete(`/accounts/${testAccount.accountNumber}`)
        .set('Authorization', `Bearer ${testUsers.admin.token}`)
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(response.body.message).toBe('Account successfully deleted');

      // Verify account is deleted
      const deletedAccount = await Account.findOne({ accountNumber: testAccount.accountNumber });
      expect(deletedAccount).toBeNull();
    });

    it('should deny access to non-admin staff', async () => {
      const response = await request(app)
        .delete(`/accounts/${testAccount.accountNumber}`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .expect(403);

      expect(response.body.status).toBe(403);
      expect(response.body.error).toBe('Access denied. Admin privileges required.');
    });

    it('should deny access to clients', async () => {
      const response = await request(app)
        .delete(`/accounts/${testAccount.accountNumber}`)
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .expect(403);

      expect(response.body.status).toBe(403);
      expect(response.body.error).toBe('Access denied. Admin privileges required.');
    });
  });

  describe('GET /accounts', () => {
    beforeEach(async () => {
      // Create test accounts with different statuses
      await createTestAccount(testUsers.client.userId, 1000, 'savings');
      const dormantAccount = await createTestAccount(testUsers.client.userId, 2000, 'current');
      dormantAccount.status = 'dormant';
      await dormantAccount.save();
    });

    it('should allow staff to get all accounts', async () => {
      const response = await request(app)
        .get('/accounts')
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(Array.isArray(response.body.data)).toBe(true);
      expect(response.body.data.length).toBe(2);
    });

    it('should filter accounts by status', async () => {
      const response = await request(app)
        .get('/accounts?status=active')
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(response.body.data.length).toBe(1);
      expect(response.body.data[0].status).toBe('active');
    });

    it('should deny access to clients', async () => {
      const response = await request(app)
        .get('/accounts')
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .expect(403);

      expect(response.body.status).toBe(403);
      expect(response.body.error).toBe('Access denied. Staff privileges required.');
    });
  });
});