const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const { seed } = require('./seed');

const DB_PATH = path.join(__dirname, '../../data/touliu.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

const initDb = () => {
  // 确保data目录存在
  const dataDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const isNewDb = !fs.existsSync(DB_PATH);
  const db = new Database(DB_PATH);

  // 启用外键约束
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  if (isNewDb) {
    console.log('[DB] 新数据库，执行schema建表...');
    const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
    db.exec(schemaSql);
    console.log('[DB] 建表完成');

    console.log('[DB] 插入种子数据...');
    seed(db);
  } else {
    console.log('[DB] 数据库已存在，跳过初始化');
  }

  return db;
};

module.exports = { initDb };
