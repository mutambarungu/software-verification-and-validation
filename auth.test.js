const request = require('supertest');
const { app } = require('./server');
const { User } = require('./models');
const { setupTestDatabase, teardownTestDatabase } = require('./test-setup');
const { waitForDatabase, cleanupTestData } = require('./test-helpers');

describe('Auth Routes', () => {
  let server;

  beforeAll(async () => {
    console.log('🔄 Setting up auth tests...');
    await setupTestDatabase();
    server = app.listen(0);
    console.log('✅ Auth test setup complete');
  }, 30000);

  afterAll(async () => {
    console.log('🔄 Tearing down auth tests...');
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
      });
    }
    await teardownTestDatabase();
    console.log('✅ Auth tests torn down');
  }, 30000);

  beforeEach(async () => {
    // Clean up before each test
    await User.deleteMany({});
    await waitForDatabase(100);
  });

  afterEach(async () => {
    // Clean up after each test
    await User.deleteMany({});
  });

  describe('POST /auth/signup', () => {
    it('should create a client user successfully', async () => {
      const userData = {
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        password: 'password123',
        type: 'client'
      };

      const response = await request(app)
        .post('/auth/signup')
        .send(userData)
        .expect(201);

      expect(response.body.status).toBe(201);
      expect(response.body.data).toHaveProperty('token');
      expect(response.body.data).toHaveProperty('id');
      expect(response.body.data.firstName).toBe('Test');
      expect(response.body.data.lastName).toBe('User');
      expect(response.body.data.email).toBe('test@example.com');
      expect(response.body.data.type).toBe('client');
      expect(response.body.data.isAdmin).toBe(false);

      // Verify user is saved in database
      const user = await User.findById(response.body.data.id);
      expect(user).toBeTruthy();
      expect(user.email).toBe('test@example.com');
      expect(user.type).toBe('client');
    });

    it('should create a staff user successfully', async () => {
      const userData = {
        email: 'staff@example.com',
        firstName: 'Staff',
        lastName: 'Member',
        password: 'password123',
        type: 'staff',
        isAdmin: false
      };

      const response = await request(app)
        .post('/auth/signup')
        .send(userData)
        .expect(201);

      expect(response.body.status).toBe(201);
      expect(response.body.data.type).toBe('staff');
      expect(response.body.data.isAdmin).toBe(false);
    });

    it('should create an admin user successfully', async () => {
      const userData = {
        email: 'admin@example.com',
        firstName: 'Admin',
        lastName: 'User',
        password: 'password123',
        type: 'staff',
        isAdmin: true
      };

      const response = await request(app)
        .post('/auth/signup')
        .send(userData)
        .expect(201);

      expect(response.body.status).toBe(201);
      expect(response.body.data.type).toBe('staff');
      expect(response.body.data.isAdmin).toBe(true);
    });

    it('should default to client type when not specified', async () => {
      const userData = {
        email: 'default@example.com',
        firstName: 'Default',
        lastName: 'User',
        password: 'password123'
      };

      const response = await request(app)
        .post('/auth/signup')
        .send(userData)
        .expect(201);

      expect(response.body.data.type).toBe('client');
      expect(response.body.data.isAdmin).toBe(false);
    });

    it('should validate required fields', async () => {
      const userData = {
        email: 'test@example.com',
        firstName: 'Test'
        // Missing lastName and password
      };

      const response = await request(app)
        .post('/auth/signup')
        .send(userData)
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toContain('"lastName" is required');
    });

    it('should validate email format', async () => {
      const userData = {
        email: 'invalid-email',
        firstName: 'Test',
        lastName: 'User',
        password: 'password123'
      };

      const response = await request(app)
        .post('/auth/signup')
        .send(userData)
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toContain('"email" must be a valid email');
    });

    it('should validate password length', async () => {
      const userData = {
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        password: '123' // Too short
      };

      const response = await request(app)
        .post('/auth/signup')
        .send(userData)
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toContain('"password" length must be at least 6 characters long');
    });

    it('should validate name lengths', async () => {
      const userData = {
        email: 'test@example.com',
        firstName: 'T', // Too short
        lastName: 'U', // Too short
        password: 'password123'
      };

      const response = await request(app)
        .post('/auth/signup')
        .send(userData)
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toContain('"firstName" length must be at least 2 characters long');
    });

    it('should validate user type', async () => {
      const userData = {
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        password: 'password123',
        type: 'invalid' // Invalid type
      };

      const response = await request(app)
        .post('/auth/signup')
        .send(userData)
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toContain('"type" must be one of [client, staff]');
    });

    it('should prevent duplicate email registration', async () => {
      const userData = {
        email: 'duplicate@example.com',
        firstName: 'First',
        lastName: 'User',
        password: 'password123'
      };

      // Create first user
      await request(app)
        .post('/auth/signup')
        .send(userData)
        .expect(201);

      // Try to create second user with same email
      const response = await request(app)
        .post('/auth/signup')
        .send({
          ...userData,
          firstName: 'Second'
        })
        .expect(409);

      expect(response.body.status).toBe(409);
      expect(response.body.error).toBe('User with this email already exists');
    });

    it('should hash password before saving', async () => {
      const userData = {
        email: 'hash@example.com',
        firstName: 'Hash',
        lastName: 'Test',
        password: 'plaintext123'
      };

      const response = await request(app)
        .post('/auth/signup')
        .send(userData)
        .expect(201);

      // Verify password is hashed
      const user = await User.findById(response.body.data.id);
      expect(user.password).not.toBe('plaintext123');
      expect(user.password.length).toBeGreaterThan(20); // Hashed passwords are much longer
    });
  });

  describe('POST /auth/signin', () => {
    let testUser;

    beforeEach(async () => {
      // Create a test user
      const userData = {
        email: 'login@example.com',
        firstName: 'Login',
        lastName: 'Test',
        password: 'password123',
        type: 'client'
      };

      const response = await request(app)
        .post('/auth/signup')
        .send(userData);

      testUser = response.body.data;
    });

    it('should login successfully with correct credentials', async () => {
      const loginData = {
        email: 'login@example.com',
        password: 'password123'
      };

      const response = await request(app)
        .post('/auth/signin')
        .send(loginData)
        .expect(200);

      expect(response.body.status).toBe(200);
      expect(response.body.data).toHaveProperty('token');
      expect(response.body.data).toHaveProperty('id');
      expect(response.body.data.email).toBe('login@example.com');
      expect(response.body.data.firstName).toBe('Login');
      expect(response.body.data.lastName).toBe('Test');
      expect(response.body.data.type).toBe('client');
    });

    it('should reject invalid email', async () => {
      const loginData = {
        email: 'wrong@example.com',
        password: 'password123'
      };

      const response = await request(app)
        .post('/auth/signin')
        .send(loginData)
        .expect(401);

      expect(response.body.status).toBe(401);
      expect(response.body.error).toBe('Invalid email or password');
    });

    it('should reject invalid password', async () => {
      const loginData = {
        email: 'login@example.com',
        password: 'wrongpassword'
      };

      const response = await request(app)
        .post('/auth/signin')
        .send(loginData)
        .expect(401);

      expect(response.body.status).toBe(401);
      expect(response.body.error).toBe('Invalid email or password');
    });

    it('should validate required fields', async () => {
      const loginData = {
        email: 'login@example.com'
        // Missing password
      };

      const response = await request(app)
        .post('/auth/signin')
        .send(loginData)
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toContain('"password" is required');
    });

    it('should validate email format', async () => {
      const loginData = {
        email: 'invalid-email',
        password: 'password123'
      };

      const response = await request(app)
        .post('/auth/signin')
        .send(loginData)
        .expect(400);

      expect(response.body.status).toBe(400);
      expect(response.body.error).toContain('"email" must be a valid email');
    });

    it('should return valid JWT token', async () => {
      const loginData = {
        email: 'login@example.com',
        password: 'password123'
      };

      const response = await request(app)
        .post('/auth/signin')
        .send(loginData)
        .expect(200);

      const token = response.body.data.token;
      expect(token).toBeTruthy();
      expect(typeof token).toBe('string');
      expect(token.split('.').length).toBe(3); // JWT has 3 parts
    });
  });

  describe('Token Authentication', () => {
    let testUser;
    let validToken;

    beforeEach(async () => {
      // Create and login a test user
      await request(app)
        .post('/auth/signup')
        .send({
          email: 'token@example.com',
          firstName: 'Token',
          lastName: 'Test',
          password: 'password123',
          type: 'client'
        });

      const loginResponse = await request(app)
        .post('/auth/signin')
        .send({
          email: 'token@example.com',
          password: 'password123'
        });

      testUser = loginResponse.body.data;
      validToken = loginResponse.body.data.token;
    });

    it('should accept valid token', async () => {
      const response = await request(app)
        .post('/accounts')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          type: 'savings',
          openingBalance: 1000
        })
        .expect(201);

      expect(response.body.status).toBe(201);
    });

    it('should reject missing token', async () => {
      const response = await request(app)
        .post('/accounts')
        .send({
          type: 'savings',
          openingBalance: 1000
        })
        .expect(401);

      expect(response.body.status).toBe(401);
      expect(response.body.error).toBe('Access token required');
    });

    it('should reject invalid token', async () => {
      const response = await request(app)
        .post('/accounts')
        .set('Authorization', 'Bearer invalid-token')
        .send({
          type: 'savings',
          openingBalance: 1000
        })
        .expect(403);

      expect(response.body.status).toBe(403);
      expect(response.body.error).toBe('Invalid or expired token');
    });

    it('should reject token for deleted user', async () => {
      // Delete the user
      await User.findByIdAndDelete(testUser.id);

      const response = await request(app)
        .post('/accounts')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          type: 'savings',
          openingBalance: 1000
        })
        .expect(401);

      expect(response.body.status).toBe(401);
      expect(response.body.error).toBe('Invalid token - user not found');
    });
  });
});