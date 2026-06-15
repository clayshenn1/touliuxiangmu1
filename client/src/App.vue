<template>
  <el-container class="app-container">
    <el-aside width="220px" class="app-aside">
      <div class="aside-logo">TikTok投流</div>
      <el-menu
        :default-active="activeMenu"
        class="aside-menu"
        background-color="#304156"
        text-color="#bfcbd9"
        active-text-color="#409EFF"
        router
      >
        <el-menu-item index="/">
          <el-icon><DataAnalysis /></el-icon>
          <span>📊 数据看板</span>
        </el-menu-item>
        <el-menu-item index="/agents">
          <el-icon><OfficeBuilding /></el-icon>
          <span>🏢 一代管理</span>
        </el-menu-item>
        <el-menu-item index="/customers">
          <el-icon><User /></el-icon>
          <span>👥 客户管理</span>
        </el-menu-item>
        <el-menu-item index="/credits">
          <el-icon><CreditCard /></el-icon>
          <span>💳 授信管理</span>
        </el-menu-item>
        <el-menu-item index="/payments">
          <el-icon><Money /></el-icon>
          <span>💰 认款充值</span>
        </el-menu-item>
        <el-menu-item index="/consumptions">
          <el-icon><TrendCharts /></el-icon>
          <span>📉 消耗管理</span>
        </el-menu-item>
        <el-menu-item index="/reconciliation">
          <el-icon><DocumentChecked /></el-icon>
          <span>📋 对账管理</span>
        </el-menu-item>
        <el-menu-item index="/rebates">
          <el-icon><Present /></el-icon>
          <span>🎁 返点管理</span>
        </el-menu-item>
        <el-menu-item index="/accounting">
          <el-icon><Notebook /></el-icon>
          <span>📒 会计出数</span>
        </el-menu-item>
      </el-menu>
    </el-aside>

    <el-container>
      <el-header class="app-header">
        TikTok投流业务管理系统
      </el-header>
      <el-main class="app-main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import {
  DataAnalysis,
  OfficeBuilding,
  User,
  CreditCard,
  Money,
  TrendCharts,
  DocumentChecked,
  Present,
  Notebook
} from '@element-plus/icons-vue'

const route = useRoute()
const activeMenu = computed(() => route.path)
</script>

<style>
html, body, #app {
  margin: 0;
  padding: 0;
  height: 100%;
  width: 100%;
}

.app-container {
  height: 100vh;
}

.app-aside {
  background-color: #304156;
  overflow-y: auto;
}

.aside-logo {
  height: 50px;
  line-height: 50px;
  text-align: center;
  color: #fff;
  font-size: 18px;
  font-weight: bold;
  background-color: #263445;
}

.aside-menu {
  border-right: none;
}

.app-header {
  background-color: #fff;
  border-bottom: 1px solid #e6e6e6;
  display: flex;
  align-items: center;
  font-size: 18px;
  font-weight: bold;
  color: #333;
  height: 50px;
  padding-left: 20px;
}

.app-main {
  background-color: #f0f2f5;
  padding: 20px;
  overflow-y: auto;
}
</style>
