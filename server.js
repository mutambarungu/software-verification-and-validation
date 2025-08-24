const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const Joi = require('joi');
require('dotenv').config();

const { User, Account, Transaction } = require('./models');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production';

// Middleware
app.use(cors());
app.use(express.json());

// Database connection
const connectDB = async () => {
  try {
    const mongoURI = process.env.MONGODB_URI || 'mongodb://localhost:27017/banka';
    await mongoose.connect(mongoURI);
    console.log('MongoDB connected successfully');
  } catch (error) {
    console.error('MongoDB connection error:', error);
    process.exit(1);
  }
};

// JWT Authentication middleware
const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({
      status: 401,
      error: 'Access token required'
    });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.id);
    
    if (!user) {
      return res.status(401).json({
        status: 401,
        error: 'Invalid token - user not found'
      });
    }
    
    req.user = user;
    next();
  } catch (error) {
    return res.status(403).json({
      status: 403,
      error: 'Invalid or expired token'
    });
  }
};

// Admin/Staff authorization middleware
const requireStaff = (req, res, next) => {
  if (req.user.type !== 'staff') {
    return res.status(403).json({
      status: 403,
      error: 'Access denied. Staff privileges required.'
    });
  }
  next();
};

// Admin authorization middleware
const requireAdmin = (req, res, next) => {
  if (req.user.type !== 'staff' || !req.user.isAdmin) {
    return res.status(403).json({
      status: 403,
      error: 'Access denied. Admin privileges required.'
    });
  }
  next();
};

// Validation schemas
const signupSchema = Joi.object({
  email: Joi.string().email().required(),
  firstName: Joi.string().min(2).required(),
  lastName: Joi.string().min(2).required(),
  password: Joi.string().min(6).required(),
  type: Joi.string().valid('client', 'staff').default('client'),
  isAdmin: Joi.boolean().default(false)
});

const signinSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required()
});

const accountSchema = Joi.object({
  type: Joi.string().valid('savings', 'current').required(),
  openingBalance: Joi.number().min(0).default(0)
});

const transactionSchema = Joi.object({
  amount: Joi.number().min(0.01).required()
});

// Routes

// POST /auth/signup - Create user account
app.post('/auth/signup', async (req, res) => {
  try {
    const { error, value } = signupSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        status: 400,
        error: error.details[0].message
      });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email: value.email });
    if (existingUser) {
      return res.status(409).json({
        status: 409,
        error: 'User with this email already exists'
      });
    }

    // Create user
    const user = new User(value);
    await user.save();

    // Generate JWT token
    const token = jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: '24h' });

    res.status(201).json({
      status: 201,
      data: {
        token,
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        type: user.type,
        isAdmin: user.isAdmin
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// POST /auth/signin - Login user
app.post('/auth/signin', async (req, res) => {
  try {
    const { error, value } = signinSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        status: 400,
        error: error.details[0].message
      });
    }

    // Find user and verify password
    const user = await User.findOne({ email: value.email });
    if (!user || !(await user.comparePassword(value.password))) {
      return res.status(401).json({
        status: 401,
        error: 'Invalid email or password'
      });
    }

    // Generate JWT token
    const token = jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: '24h' });

    res.json({
      status: 200,
      data: {
        token,
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        type: user.type,
        isAdmin: user.isAdmin
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// POST /accounts - Create bank account
app.post('/accounts', authenticateToken, async (req, res) => {
  try {
    const { error, value } = accountSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        status: 400,
        error: error.details[0].message
      });
    }

    // Create account
    const account = new Account({
      owner: req.user._id,
      type: value.type,
      balance: value.openingBalance || 0
    });

    await account.save();
    await account.populate('owner', 'firstName lastName email');

    res.status(201).json({
      status: 201,
      data: {
        accountNumber: account.accountNumber,
        firstName: account.owner.firstName,
        lastName: account.owner.lastName,
        email: account.owner.email,
        type: account.type,
        openingBalance: account.balance
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// PATCH /accounts/:accountNumber - Activate/deactivate account
app.patch('/accounts/:accountNumber', authenticateToken, requireStaff, async (req, res) => {
  try {
    const { status } = req.body;
    
    if (!status || !['active', 'dormant'].includes(status)) {
      return res.status(400).json({
        status: 400,
        error: 'Status must be either "active" or "dormant"'
      });
    }

    const account = await Account.findOneAndUpdate(
      { accountNumber: req.params.accountNumber },
      { status },
      { new: true }
    );

    if (!account) {
      return res.status(404).json({
        status: 404,
        error: 'Account not found'
      });
    }

    res.json({
      status: 200,
      data: {
        accountNumber: account.accountNumber,
        status: account.status
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// DELETE /accounts/:accountNumber - Delete account
app.delete('/accounts/:accountNumber', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const account = await Account.findOneAndDelete({ 
      accountNumber: req.params.accountNumber 
    });

    if (!account) {
      return res.status(404).json({
        status: 404,
        error: 'Account not found'
      });
    }

    // Delete related transactions
    await Transaction.deleteMany({ accountNumber: account.accountNumber });

    res.json({
      status: 200,
      message: 'Account successfully deleted'
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// POST /transactions/:accountNumber/debit - Debit account
app.post('/transactions/:accountNumber/debit', authenticateToken, requireStaff, async (req, res) => {
  try {
    const { error, value } = transactionSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        status: 400,
        error: error.details[0].message
      });
    }

    const account = await Account.findOne({ 
      accountNumber: req.params.accountNumber,
      status: 'active'
    });

    if (!account) {
      return res.status(404).json({
        status: 404,
        error: 'Active account not found'
      });
    }

    if (account.balance < value.amount) {
      return res.status(400).json({
        status: 400,
        error: 'Insufficient funds'
      });
    }

    const oldBalance = account.balance;
    const newBalance = oldBalance - value.amount;

    // Create transaction
    const transaction = new Transaction({
      type: 'debit',
      accountNumber: account.accountNumber,
      cashier: req.user._id,
      amount: value.amount,
      oldBalance,
      newBalance
    });

    await transaction.save();

    // Update account balance
    account.balance = newBalance;
    await account.save();

    res.json({
      status: 200,
      data: {
        transactionId: transaction._id,
        accountNumber: account.accountNumber.toString(),
        amount: value.amount,
        cashier: req.user._id,
        transactionType: 'debit',
        accountBalance: newBalance.toString()
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// POST /transactions/:accountNumber/credit - Credit account
app.post('/transactions/:accountNumber/credit', authenticateToken, requireStaff, async (req, res) => {
  try {
    const { error, value } = transactionSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        status: 400,
        error: error.details[0].message
      });
    }

    const account = await Account.findOne({ 
      accountNumber: req.params.accountNumber,
      status: 'active'
    });

    if (!account) {
      return res.status(404).json({
        status: 404,
        error: 'Active account not found'
      });
    }

    const oldBalance = account.balance;
    const newBalance = oldBalance + value.amount;

    // Create transaction
    const transaction = new Transaction({
      type: 'credit',
      accountNumber: account.accountNumber,
      cashier: req.user._id,
      amount: value.amount,
      oldBalance,
      newBalance
    });

    await transaction.save();

    // Update account balance
    account.balance = newBalance;
    await account.save();

    res.json({
      status: 200,
      data: {
        transactionId: transaction._id,
        accountNumber: account.accountNumber.toString(),
        amount: value.amount,
        cashier: req.user._id,
        transactionType: 'credit',
        accountBalance: newBalance.toString()
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// GET /accounts/:accountNumber/transactions - Get account transaction history
app.get('/accounts/:accountNumber/transactions', authenticateToken, async (req, res) => {
  try {
    const accountNumber = parseInt(req.params.accountNumber);
    
    // Check if account exists and user has access
    const account = await Account.findOne({ accountNumber }).populate('owner');
    if (!account) {
      return res.status(404).json({
        status: 404,
        error: 'Account not found'
      });
    }

    // Check authorization (account owner or staff)
    if (req.user.type === 'client' && account.owner._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        status: 403,
        error: 'Access denied'
      });
    }

    const transactions = await Transaction.find({ accountNumber })
      .sort({ createdAt: -1 });

    const data = transactions.map(transaction => ({
      transactionId: transaction._id,
      createdOn: transaction.createdAt,
      type: transaction.type,
      accountNumber: transaction.accountNumber,
      amount: transaction.amount,
      oldBalance: transaction.oldBalance,
      newBalance: transaction.newBalance
    }));

    res.json({
      status: 200,
      data
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// GET /transactions/:transactionId - Get specific transaction
app.get('/transactions/:transactionId', authenticateToken, async (req, res) => {
  try {
    const transaction = await Transaction.findById(req.params.transactionId);
    
    if (!transaction) {
      return res.status(404).json({
        status: 404,
        error: 'Transaction not found'
      });
    }

    // Check authorization (account owner or staff)
    if (req.user.type === 'client') {
      const account = await Account.findOne({ accountNumber: transaction.accountNumber });
      if (!account || account.owner.toString() !== req.user._id.toString()) {
        return res.status(403).json({
          status: 403,
          error: 'Access denied'
        });
      }
    }

    res.json({
      status: 200,
      data: {
        transactionId: transaction._id,
        createdOn: transaction.createdAt,
        type: transaction.type,
        accountNumber: transaction.accountNumber,
        amount: transaction.amount,
        oldBalance: transaction.oldBalance,
        newBalance: transaction.newBalance
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// GET /user/:email/accounts - Get user's accounts
app.get('/user/:email/accounts', authenticateToken, requireStaff, async (req, res) => {
  try {
    const user = await User.findOne({ email: req.params.email });
    if (!user) {
      return res.status(404).json({
        status: 404,
        error: 'User not found'
      });
    }

    const accounts = await Account.find({ owner: user._id });

    const data = accounts.map(account => ({
      createdOn: account.createdAt,
      accountNumber: account.accountNumber,
      type: account.type,
      status: account.status,
      balance: account.balance
    }));

    res.json({
      status: 200,
      accounts: data
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// GET /accounts/:accountNumber - Get specific account
app.get('/accounts/:accountNumber', authenticateToken, async (req, res) => {
  try {
    const account = await Account.findOne({ 
      accountNumber: req.params.accountNumber 
    }).populate('owner', 'email');

    if (!account) {
      return res.status(404).json({
        status: 404,
        error: 'Account not found'
      });
    }

    // Check authorization (account owner or staff)
    if (req.user.type === 'client' && account.owner._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        status: 403,
        error: 'Access denied'
      });
    }

    res.json({
      status: 200,
      data: {
        createdOn: account.createdAt,
        accountNumber: account.accountNumber,
        ownerEmail: account.owner.email,
        type: account.type,
        status: account.status,
        balance: account.balance
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// GET /accounts - Get all accounts (with optional status filter)
app.get('/accounts', authenticateToken, requireStaff, async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && ['active', 'dormant', 'draft'].includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const accounts = await Account.find(filter).populate('owner', 'email');

    const data = accounts.map(account => ({
      createdOn: account.createdAt,
      accountNumber: account.accountNumber,
      ownerEmail: account.owner.email,
      type: account.type,
      status: account.status,
      balance: account.balance
    }));

    res.json({
      status: 200,
      data
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      error: 'Internal server error'
    });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    status: 500,
    error: 'Something went wrong!'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    status: 404,
    error: 'Route not found'
  });
});

// Start server
const startServer = async () => {
  if (process.env.NODE_ENV !== 'test') {
    await connectDB();
  }
  
  const server = app.listen(PORT, () => {
    if (process.env.NODE_ENV !== 'test') {
      console.log(`🚀 Banka API server running on port ${PORT}`);
    }
  });

  return server;
};

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully');
  process.exit(0);
});

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };