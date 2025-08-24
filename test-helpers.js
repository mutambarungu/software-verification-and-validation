const request = require('supertest');
const { User, Account, Transaction, AccountCounter } = require('./models');

// Create test users with optional silent logging
const createTestUsers = async (app, options = {}) => {
  const { silent = false } = options;
  if (!silent) console.log('🔄 Creating test users...');

  try {
    await User.deleteMany({
      email: {
        $in: ['client@example.com', 'staff@example.com', 'admin@example.com']
      }
    });

    const createUser = async (userData) => {
      const res = await request(app)
        .post('/auth/signup')
        .send(userData);
      if (res.status !== 201) throw new Error(`Failed to create user: ${res.body.error}`);
      return { token: res.body.data.token, userId: res.body.data.id, email: userData.email };
    };

    const client = await createUser({
      email: 'client@example.com',
      firstName: 'Client',
      lastName: 'User',
      password: 'password123',
      type: 'client'
    });

    const staff = await createUser({
      email: 'staff@example.com',
      firstName: 'Staff',
      lastName: 'User',
      password: 'password123',
      type: 'staff',
      isAdmin: false
    });

    const admin = await createUser({
      email: 'admin@example.com',
      firstName: 'Admin',
      lastName: 'User',
      password: 'password123',
      type: 'staff',
      isAdmin: true
    });

    if (!silent) {
      console.log('✅ Test users created successfully');
      console.log('Client token:', client.token ? 'Present' : 'Missing');
      console.log('Staff token:', staff.token ? 'Present' : 'Missing');
      console.log('Admin token:', admin.token ? 'Present' : 'Missing');
    }

    return { client, staff, admin };
  } catch (error) {
    if (!silent) console.error('❌ Error creating test users:', error);
    throw error;
  }
};

// Create a test account with optional logging
const createTestAccount = async (ownerId, balance = 1000, type = 'savings', options = {}) => {
  const { silent = false } = options;
  if (!silent) console.log('🔄 Creating test account...');

  try {
    const account = new Account({ owner: ownerId, type, balance, status: 'active' });
    await account.save();
    if (!silent) console.log('✅ Test account created:', account.accountNumber);
    return account;
  } catch (error) {
    if (!silent) console.error('❌ Error creating test account:', error);
    throw error;
  }
};

// Retry operation
const retryOperation = async (operation, maxRetries = 3, delay = 1000) => {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await operation();
    } catch (error) {
      if (i === maxRetries - 1) throw error;
      await new Promise(resolve => setTimeout(resolve, delay * (i + 1)));
    }
  }
};

// Wait utility
const waitForDatabase = async (ms = 500) => new Promise(resolve => setTimeout(resolve, ms));

// Create test transaction
const createTestTransaction = async (accountNumber, type, amount, oldBalance, newBalance, cashierId) => {
  const transaction = new Transaction({ type, accountNumber, cashier: cashierId, amount, oldBalance, newBalance });
  await transaction.save();
  return transaction;
};

// Cleanup test data
const cleanupTestData = async () => {
  try {
    await Transaction.deleteMany({});
    await Account.deleteMany({});
    await User.deleteMany({});
    await AccountCounter.deleteMany({});
    console.log('✅ Test data cleaned up');
  } catch (error) {
    console.error('❌ Error cleaning up test data:', error);
    throw error;
  }
};

// Verify token - fixed to always return a boolean
const verifyToken = (token) => {
  return Boolean(token && typeof token === 'string' && token.length > 20);
};

module.exports = {
  createTestUsers,
  createTestAccount,
  createTestTransaction,
  retryOperation,
  waitForDatabase,
  cleanupTestData,
  verifyToken
};
