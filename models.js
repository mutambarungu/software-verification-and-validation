const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// User Schema
const userSchema = new mongoose.Schema({
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    validate: {
      validator: function(email) {
        return /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/.test(email);
      },
      message: 'Please enter a valid email'
    }
  },
  firstName: {
    type: String,
    required: [true, 'First name is required'],
    trim: true,
    minlength: [2, 'First name must be at least 2 characters']
  },
  lastName: {
    type: String,
    required: [true, 'Last name is required'],
    trim: true,
    minlength: [2, 'Last name must be at least 2 characters']
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [6, 'Password must be at least 6 characters']
  },
  type: {
    type: String,
    required: [true, 'User type is required'],
    enum: ['client', 'staff'],
    default: 'client'
  },
  isAdmin: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Hash password before saving
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();
  
  try {
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

// Account Counter Schema for generating account numbers
const accountCounterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  sequence_value: { type: Number, default: 1000000000 }
});

const AccountCounter = mongoose.model('AccountCounter', accountCounterSchema);

// Account Schema
const accountSchema = new mongoose.Schema({
  accountNumber: {
    type: Number,
    unique: true,
    index: true
    // Remove required: true, we'll generate it automatically
  },
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Account owner is required']
  },
  type: {
    type: String,
    required: [true, 'Account type is required'],
    enum: ['savings', 'current']
  },
  status: {
    type: String,
    enum: ['active', 'dormant', 'draft'],
    default: 'active'
  },
  balance: {
    type: Number,
    default: 0,
    min: [0, 'Balance cannot be negative']
  }
}, {
  timestamps: true
});

// Generate account number before saving
accountSchema.pre('save', async function(next) {
  if (!this.isNew || this.accountNumber) {
    return next();
  }

  try {
    const counter = await AccountCounter.findByIdAndUpdate(
      'accountNumber',
      { $inc: { sequence_value: 1 } },
      { new: true, upsert: true }
    );
    
    this.accountNumber = counter.sequence_value;
    next();
  } catch (error) {
    next(error);
  }
});

// Transaction Schema
const transactionSchema = new mongoose.Schema({
  type: {
    type: String,
    required: [true, 'Transaction type is required'],
    enum: ['credit', 'debit']
  },
  accountNumber: {
    type: Number,
    required: [true, 'Account number is required'],
    index: true
  },
  cashier: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Cashier is required']
  },
  amount: {
    type: Number,
    required: [true, 'Amount is required'],
    min: [0.01, 'Amount must be greater than 0']
  },
  oldBalance: {
    type: Number,
    required: [true, 'Old balance is required'],
    min: [0, 'Old balance cannot be negative']
  },
  newBalance: {
    type: Number,
    required: [true, 'New balance is required'],
    min: [0, 'New balance cannot be negative']
  }
}, {
  timestamps: true
});

// Create indexes for better performance
transactionSchema.index({ accountNumber: 1, createdAt: -1 });
transactionSchema.index({ cashier: 1, createdAt: -1 });

// Validation for transaction logic
transactionSchema.pre('save', function(next) {
  if (this.type === 'debit') {
    if (this.newBalance !== (this.oldBalance - this.amount)) {
      return next(new Error('Invalid debit calculation'));
    }
  } else if (this.type === 'credit') {
    if (this.newBalance !== (this.oldBalance + this.amount)) {
      return next(new Error('Invalid credit calculation'));
    }
  }
  next();
});

// Create models
const User = mongoose.model('User', userSchema);
const Account = mongoose.model('Account', accountSchema);
const Transaction = mongoose.model('Transaction', transactionSchema);

module.exports = {
  User,
  Account,
  Transaction,
  AccountCounter
};