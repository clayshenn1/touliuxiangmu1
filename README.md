# TikTok投流业务管理系统 - 本地部署教程

## 前置要求

请确保电脑已安装 **Node.js**（v16 或以上版本）。

下载地址：https://nodejs.org/zh-cn （选择 LTS 版本，一路下一步安装即可）

安装完成后，打开终端验证：
```bash
node -v
```
能看到版本号（如 `v20.x.x`）即表示安装成功。

---

## 第一步：下载项目代码

### 方式一：直接下载 ZIP（推荐，不需要安装 Git）

1. 打开浏览器访问：https://github.com/clayshenn1/touliuxiangmu1
2. 点击绿色的 **Code** 按钮
3. 选择 **Download ZIP**
4. 下载完成后解压到任意目录（如 `D:\touliuxiangmu1`）

### 方式二：Git 克隆（需要安装 Git）

```bash
git clone https://github.com/clayshenn1/touliuxiangmu1.git
cd touliuxiangmu1
```

---

## 第二步：安装依赖

打开终端（Windows 按 `Win + R`，输入 `cmd` 回车），依次执行：

### 安装后端依赖
```bash
cd D:\touliuxiangmu1\server
npm install
```

### 安装前端依赖
```bash
cd D:\touliuxiangmu1\client
npm install
```

> 💡 提示：把上面的 `D:\touliuxiangmu1` 替换为你实际解压的目录路径。

---

## 第三步：启动系统

需要打开 **两个终端窗口**，分别启动后端和前端。

### 终端1 - 启动后端服务

```bash
cd D:\touliuxiangmu1\server
npm start
```

看到以下提示表示后端启动成功：
```
[Server] 投流业务后端服务已启动: http://localhost:3000
```

### 终端2 - 启动前端服务

```bash
cd D:\touliuxiangmu1\client
npm run dev
```

看到以下提示表示前端启动成功：
```
VITE vx.x.x ready in xxx ms
➜ Local: http://localhost:5173/
```

---

## 第四步：打开系统

在浏览器中访问：

**http://localhost:5173**

即可看到完整的 TikTok投流业务管理系统，包括：
- 📊 数据看板（总览统计 + 图表）
- 🏢 一代管理
- 👥 客户管理
- 💳 授信管理
- 💰 认款充值
- 📉 消耗管理
- 📋 对账管理
- 🎁 返点管理
- 📒 会计出数

---

## 常见问题

### Q: npm install 报错怎么办？
A: 检查 Node.js 是否正确安装（`node -v` 能输出版本号）。如网络慢可使用淘宝镜像：
```bash
npm config set registry https://registry.npmmirror.com
```
然后重新执行 `npm install`。

### Q: 启动时提示端口被占用？
A: 关闭之前占用端口的程序，或在另一个终端执行：
```bash
# 查看3000端口占用
netstat -ano | findstr :3000
# 结束对应进程（替换PID为实际数字）
taskkill /PID 对应PID /F
```

### Q: 前端页面空白 / API报错？
A: 请确保后端已先启动成功（终端1显示 `http://localhost:3000`），然后再启动前端。

### Q: 如何重置数据？
A: 删除 `server/data/` 目录下的数据库文件，重启后端即可恢复初始示例数据：
```bash
cd D:\touliuxiangmu1\server
del data\touliu.db
npm start
```

---

## 在线演示版

如果不想本地部署，也可以直接访问在线版：

**https://touliuxiangmu1.vercel.app**

> 注意：在线版为演示模式，数据不会永久保存。本地版数据会持久保存在本地数据库中。
