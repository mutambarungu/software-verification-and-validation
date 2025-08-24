const request = require('supertest');
const { app } = require('./server');
const { User, Account, Transaction } = require('./models');
const { setupTestDatabase, teardownTestDatabase } = require('./test-setup');
const { createTestUsers, createTestAccount, retryOperation, waitForDatabase } = require('./test-helpers');

describe('Transaction Routes', () => {
  let server;
  let testUsers;
  let testAccount;

  beforeAll(async () => {
    console.log('🔄 Setting up transaction tests...');
    await setupTestDatabase();
    server = app.listen(0);
    
    // Create test users
    testUsers = await createTestUsers(app);
    
    console.log('✅ Transaction test setup complete');
  }, 30000);

  afterAll(async () => {
    console.log('🔄 Tearing down transaction tests...');
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
      });
    }
    await teardownTestDatabase();
    console.log('✅ Transaction tests torn down');
  }, 30000);

  beforeEach(async () => {
    // Clean up before each test
    await Transaction.deleteMany({});
    await Account.deleteMany({});
    
    // Create a test account with balance
    testAccount = await createTestAccount(testUsers.client.userId, 1000, 'savings');
    await waitForDatabase(100);
  }, 10000);

  afterEach(async () => {
    // Clean up after each test
    await Transaction.deleteMany({});
    await Account.deleteMany({});
  }, 10000);

  describe('POST /transactions/:accountNumber/credit', () => {
    it('should credit account successfully', async () => {
      const creditData = {
        amount: 500
      };

      const response = await retryOperation(async () => {
        return await request(app)
          .post(`/transactions/${testAccount.accountNumber}/credit`)
          .set('Authorization', `Bearer ${testUsers.staff.token}`)
          .send(creditData)
          .expect(200);
      });

      expect(response.body.status).toBe(200);
      expect(response.body.data.transactionType).toBe('credit');
      expect(response.body.data.amount).toBe(500);
      expect(response.body.data.accountBalance).toBe('1500');
      expect(response.body.data.accountNumber).toBe(testAccount.accountNumber.toString());

      // Verify account balance is updated
      const updatedAccount = await Account.findOne({ accountNumber: testAccount.accountNumber });
      expect(updatedAccount.balance).toBe(1500);

      // Verify transaction is saved
      const transaction = await Transaction.findById(response.body.data.transactionId);
      expect(transaction).toBeTruthy();
      expect(transaction.type).toBe('credit');
      expect(transaction.amount).toBe(500);
      expect(transaction.oldBalance).toBe(1000);
      expect(transaction.newBalance).toBe(1500);
    });

    it('should require staff privileges', async () => {
      const creditData = {
        amount: 500
      };

      const response = await request(app)
        .post(`/transactions/${testAccount.accountNumber}/credit`)
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .send(creditData)
        .expect(403);

      expect(response.body.status).toBe(403);
      expect(response.body.error).toBe('Access denied. Staff privileges required.');
    });

    it('should validate amount', async () => {
      const creditData = {
        amount: 0
      };

      const response = await request(app)
        .post(`/transactions/${testAccount.accountNumber}/credit`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .send(creditData)
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toContain('"amount" must be greater than or equal to 0.01');
    });

    it('should return 404 for non-existent account', async () => {
      const creditData = {
        amount: 500
      };

      const response = await request(app)
        .post('/transactions/9999999999/credit')
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .send(creditData)
        .expect(404);

      expect(response.body.status).toBe(404);
      expect(response.body.error).toBe('Active account not found');
    });

    it('should not allow credit to dormant account', async () => {
      // Make account dormant
      testAccount.status = 'dormant';
      await testAccount.save();

      const creditData = {
        amount: 500
      };

      const response = await request(app)
        .post(`/transactions/${testAccount.accountNumber}/credit`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .send(creditData)
        .expect(404);

      expect(response.body.status).toBe(404);
      expect(response.body.error).toBe('Active account not found');
    });
  });

  describe('POST /transactions/:accountNumber/debit', () => {
    it('should debit account successfully', async () => {
      const debitData = {
        amount: 300
      };

      const response = await retryOperation(async () => {
        return await request(app)
          .post(`/transactions/${testAccount.accountNumber}/debit`)
          .set('Authorization', `Bearer ${testUsers.staff.token}`)
          .send(debitData)
          .expect(200);
      });

      expect(response.body.status).toBe(200);
      expect(response.body.data.transactionType).toBe('debit');
      expect(response.body.data.amount).toBe(300);
      expect(response.body.data.accountBalance).toBe('700');
      expect(response.body.data.accountNumber).toBe(testAccount.accountNumber.toString());

      // Verify account balance is updated
      const updatedAccount = await Account.findOne({ accountNumber: testAccount.accountNumber });
      expect(updatedAccount.balance).toBe(700);

      // Verify transaction is saved
      const transaction = await Transaction.findById(response.body.data.transactionId);
      expect(transaction).toBeTruthy();
      expect(transaction.type).toBe('debit');
      expect(transaction.amount).toBe(300);
      expect(transaction.oldBalance).toBe(1000);
      expect(transaction.newBalance).toBe(700);
    });

    it('should reject debit when insufficient funds', async () => {
      const debitData = {
        amount: 1500 // More than account balance
      };

      const response = await request(app)
        .post(`/transactions/${testAccount.accountNumber}/debit`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .send(debitData)
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toBe('Insufficient funds');

      // Verify account balance is unchanged
      const unchangedAccount = await Account.findOne({ accountNumber: testAccount.accountNumber });
      expect(unchangedAccount.balance).toBe(1000);
    });

    it('should require staff privileges', async () => {
      const debitData = {
        amount: 300
      };

      const response = await request(app)
        .post(`/transactions/${testAccount.accountNumber}/debit`)
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .send(debitData)
        .expect(403);

      expect(response.body.status).toBe(403);
      expect(response.body.error).toBe('Access denied. Staff privileges required.');
    });
  });

  describe('GET /accounts/:accountNumber/transactions', () => {
    beforeEach(async () => {
      // Create some test transactions
      await request(app)
        .post(`/transactions/${testAccount.accountNumber}/credit`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .send({ amount: 500 });

      await request(app)
        .post(`/transactions/${testAccount.accountNumber}/debit`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .send({ amount: 200 });

      await waitForDatabase(200);
    });

    it('should allow account owner to view transaction history', async () => {
      const response = await request(app)
        .get(`/accounts/${testAccount.accountNumber}/transactions`)
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(Array.isArray(response.body.data)).toBe(true);
      expect(response.body.data.length).toBe(2);
      
      // Check if transactions are sorted by most recent first
      const transactions = response.body.data;
      expect(new Date(transactions[0].createdOn).getTime())
        .toBeGreaterThanOrEqual(new Date(transactions[1].createdOn).getTime());
    });

    it('should allow staff to view transaction history', async () => {
      const response = await request(app)
        .get(`/accounts/${testAccount.accountNumber}/transactions`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(Array.isArray(response.body.data)).toBe(true);
      expect(response.body.data.length).toBe(2);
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
        .get(`/accounts/${testAccount.accountNumber}/transactions`)
        .set('Authorization', `Bearer ${anotherClientResponse.body.data.token}`)
        .expect(403);

      expect(response.body.status).toBe(403);
      expect(response.body.error).toBe('Access denied');
    });

    it('should return 404 for non-existent account', async () => {
      const response = await request(app)
        .get('/accounts/9999999999/transactions')
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .expect(404);

      expect(response.body.status).toBe(404);
      expect(response.body.error).toBe('Account not found');
    });
  });

  describe('GET /transactions/:transactionId', () => {
    let testTransaction;

    beforeEach(async () => {
      // Create a test transaction
      const creditResponse = await request(app)
        .post(`/transactions/${testAccount.accountNumber}/credit`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .send({ amount: 500 });

      testTransaction = creditResponse.body.data;
    });

    it('should allow account owner to view transaction details', async () => {
      const response = await request(app)
        .get(`/transactions/${testTransaction.transactionId}`)
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(response.body.data.transactionId).toBe(testTransaction.transactionId);
      expect(response.body.data.type).toBe('credit');
      expect(response.body.data.amount).toBe(500);
      expect(response.body.data.accountNumber).toBe(testAccount.accountNumber);
    });

    it('should allow staff to view transaction details', async () => {
      const response = await request(app)
        .get(`/transactions/${testTransaction.transactionId}`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(response.body.data.transactionId).toBe(testTransaction.transactionId);
    });

    it('should deny access to non-owner client', async () => {
      // Create another client
      const anotherClientResponse = await request(app)
        .post('/auth/signup')
        .send({
          email: 'another2@example.com',
          firstName: 'Another',
          lastName: 'Client',
          password: 'password123',
          type: 'client'
        });

      const response = await request(app)
        .get(`/transactions/${testTransaction.transactionId}`)
        .set('Authorization', `Bearer ${anotherClientResponse.body.data.token}`)
        .expect(403);

      expect(response.body.status).toBe(403);
      expect(response.body.error).toBe('Access denied');
    });

    it('should return 404 for non-existent transaction', async () => {
      const fakeId = '507f1f77bcf86cd799439011'; // Valid ObjectId format
      
      const response = await request(app)
        .get(`/transactions/${fakeId}`)
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .expect(404);

      expect(response.body.status).toBe(404);
      expect(response.body.error).toBe('Transaction not found');
    });
  });

  describe('GET /user/:email/accounts', () => {
    beforeEach(async () => {
      // Create additional accounts for the client
      await createTestAccount(testUsers.client.userId, 2000, 'current');
      await waitForDatabase(100);
    });

    it('should allow staff to get user accounts by email', async () => {
      const response = await request(app)
        .get(`/user/${testUsers.client.email}/accounts`)
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(Array.isArray(response.body.accounts)).toBe(true);
      expect(response.body.accounts.length).toBe(2);
      
      // Check account details
      const accounts = response.body.accounts;
      expect(accounts.some(acc => acc.type === 'savings')).toBe(true);
      expect(accounts.some(acc => acc.type === 'current')).toBe(true);
    });

    it('should deny access to clients', async () => {
      const response = await request(app)
        .get(`/user/${testUsers.client.email}/accounts`)
        .set('Authorization', `Bearer ${testUsers.client.token}`)
        .expect(403);

      expect(response.body.status).toBe(403);
      expect(response.body.error).toBe('Access denied. Staff privileges required.');
    });

    it('should return 404 for non-existent user', async () => {
      const response = await request(app)
        .get('/user/nonexistent@example.com/accounts')
        .set('Authorization', `Bearer ${testUsers.staff.token}`)
        .expect(404);

      expect(response.body.status).toBe(404);
      expect(response.body.error).toBe('User not found');
    });
  });
});