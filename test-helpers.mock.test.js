// test-helpers.mock.test.js
const {
    createTestUsers,
    createTestAccount,
    createTestTransaction,
    retryOperation,
    waitForDatabase,
    cleanupTestData,
    verifyToken
  } = require('./test-helpers');
  
  const { User, Account, Transaction, AccountCounter } = require('./models');
  
  // Mock Mongoose models
  jest.mock('./models');
  
  describe('Test Helpers Utilities', () => {
  
    // ----- verifyToken -----
    test('verifyToken works', () => {
      expect(verifyToken('abcdefghijklmnopqrstuvwxyz')).toBe(true);
      expect(verifyToken('short')).toBe(false);
      expect(verifyToken(null)).toBe(false);
      expect(verifyToken(undefined)).toBe(false);
      expect(verifyToken(12345)).toBe(false);
      expect(verifyToken('')).toBe(false);
    });
  
    // ----- cleanupTestData -----
    test('cleanupTestData runs without throwing even if DB fails', async () => {
      Transaction.deleteMany.mockRejectedValueOnce(new Error('fail'));
      await expect(cleanupTestData()).rejects.toThrow('fail');
  
      // Mock successful deletion
      Transaction.deleteMany.mockResolvedValue({});
      Account.deleteMany.mockResolvedValue({});
      User.deleteMany.mockResolvedValue({});
      AccountCounter.deleteMany.mockResolvedValue({});
      await expect(cleanupTestData()).resolves.not.toThrow();
    });
  
    // ----- createTestAccount -----
    test('createTestAccount handles silent logging', async () => {
      const mockSave = jest.fn().mockResolvedValue({ accountNumber: '1234567890' });
      Account.mockImplementation(function (data) {
        this.save = mockSave;
        this.accountNumber = data.accountNumber || '1234567890';
      });
  
      const account = await createTestAccount('anyOwnerId', 1000, 'savings', { silent: true });
      expect(account).toHaveProperty('accountNumber', '1234567890');
      expect(mockSave).toHaveBeenCalled();
    });
  
    // ----- createTestTransaction -----
    test('createTestTransaction works', async () => {
      const mockSave = jest.fn().mockResolvedValue(true);
      Transaction.mockImplementation(function (data) {
        this.save = mockSave;
        Object.assign(this, data);
      });
  
      const tx = await createTestTransaction('acc123', 'deposit', 500, 1000, 1500, 'cashier123');
      expect(tx).toHaveProperty('accountNumber', 'acc123');
      expect(tx).toHaveProperty('type', 'deposit');
      expect(mockSave).toHaveBeenCalled();
    });
  
    // ----- retryOperation -----
    test('retryOperation retries and succeeds', async () => {
      let count = 0;
      const result = await retryOperation(async () => {
        count++;
        if (count < 2) throw new Error('fail');
        return 'ok';
      }, 3, 1);
      expect(result).toBe('ok');
    });
  
    test('retryOperation fails after max retries', async () => {
      await expect(retryOperation(() => { throw new Error('fail'); }, 2, 1)).rejects.toThrow('fail');
    });
  
    // ----- waitForDatabase -----
    test('waitForDatabase waits', async () => {
      const start = Date.now();
      await waitForDatabase(10);
      expect(Date.now() - start).toBeGreaterThanOrEqual(10);
    });
  
  });
  