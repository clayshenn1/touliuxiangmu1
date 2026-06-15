const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const { initDb } = require('./db/init');

// 路由模块
const agentsRouter = require('./routes/agents');
const customersRouter = require('./routes/customers');
const accountsRouter = require('./routes/accounts');
const creditsRouter = require('./routes/credits');
const paymentsRouter = require('./routes/payments');
const consumptionsRouter = require('./routes/consumptions');
const reconciliationRouter = require('./routes/reconciliation');
const rebatesRouter = require('./routes/rebates');
const accountingRouter = require('./routes/accounting');
const dashboardRouter = require('./routes/dashboard');

const app = express();
const PORT = 3000;

// 中间件
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// 初始化数据库
const db = initDb();

// 将db实例挂载到app上，供路由使用
app.set('db', db);

// 注册路由
app.use('/api', agentsRouter);
app.use('/api', customersRouter);
app.use('/api', accountsRouter);
app.use('/api', creditsRouter);
app.use('/api', paymentsRouter);
app.use('/api', consumptionsRouter);
app.use('/api', reconciliationRouter);
app.use('/api', rebatesRouter);
app.use('/api', accountingRouter);
app.use('/api', dashboardRouter);

// 健康检查
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 启动服务
app.listen(PORT, () => {
  console.log(`[Server] 投流业务后端服务已启动: http://localhost:${PORT}`);
});

module.exports = app;
