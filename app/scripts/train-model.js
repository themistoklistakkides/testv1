const { trainModel } = require('../server/valuation');

(async () => {
  console.log('Training valuation model from comparables in the database…');
  const result = await trainModel();
  console.log(`Trained on ${result.trainingRows} rows (${result.testRows} held out for evaluation).`);
  if (result.mae != null) {
    console.log(`Test MAE: €${Math.round(result.mae).toLocaleString()}  |  R²: ${result.r2.toFixed(3)}`);
  }
})().catch((err) => {
  console.error('Training failed:', err.message);
  process.exit(1);
});
