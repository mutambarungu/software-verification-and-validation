// models.test.js
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const bcrypt = require('bcryptjs');
const { User, Account, Transaction, AccountCounter } = require('./models');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

afterEach(async () => {
  await User.deleteMany();
  await Account.deleteMany();
  await Transaction.deleteMany();
  await AccountCounter.deleteMany();
});

describe('User Model', () => {
  it('hashes password before save and validates email', async () => {
    const user = new User({
      email: 'test@example.com',
      firstName: 'John',
      lastName: 'Doe',
      password: 'password123',
      type: 'client'
    });
    await user.save();

    expect(user.password).not.toBe('password123');
    const isMatch = await user.comparePassword('password123');
    expect(isMatch).toBe(true);
  });

  it('throws validation error for invalid email', async () => {
    const user = new User({
      email: 'invalid-email',
      firstName: 'Jane',
      lastName: 'Doe',
      password: 'password123',
      type: 'client'
    });
    await expect(user.save()).rejects.toThrow(/Please enter a valid email/);
  });
});

describe('Account Model', () => {
    it('auto-generates accountNumber on save', async () => {
      const user = await User.create({
        email: 'owner@example.com',
        firstName: 'Owner',
        lastName: 'User',
        password: 'password123',
        type: 'client'
      });
  
      // Seed the AccountCounter
      await AccountCounter.create({ _id: 'accountNumber', sequence_value: 1000000000 });
  
      const account = new Account({
        owner: user._id,
        type: 'savings',
        balance: 1000
      });
  
      await account.save();
      expect(account.accountNumber).toBeGreaterThan(1000000000);
    });
  });
  

describe('Transaction Model', () => {
  it('validates credit and debit calculations', async () => {
    const user = await User.create({
      email: 'cashier@example.com',
      firstName: 'Cashier',
      lastName: 'User',
      password: 'password123',
      type: 'staff'
    });

    const account = await Account.create({
      owner: user._id,
      type: 'savings',
      balance: 1000
    });

    // valid credit
    const credit = new Transaction({
      type: 'credit',
      accountNumber: account.accountNumber,
      cashier: user._id,
      amount: 500,
      oldBalance: 1000,
      newBalance: 1500
    });
    await expect(credit.save()).resolves.toBeDefined();

    // invalid debit
    const debit = new Transaction({
      type: 'debit',
      accountNumber: account.accountNumber,
      cashier: user._id,
      amount: 300,
      oldBalance: 1500,
      newBalance: 1300 // should be 1200
    });
    await expect(debit.save()).rejects.toThrow(/Invalid debit calculation/);
  });
});
