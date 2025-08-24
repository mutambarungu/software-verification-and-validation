const mongoose = require('mongoose');

module.exports = async () => {
  // Ensure all connections are closed
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  
  // Force close any remaining connections
  await mongoose.connection.close(true);
  
  console.log('✅ Global teardown completed');
};