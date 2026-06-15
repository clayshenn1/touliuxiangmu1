<template>
  <div class="dashboard" v-loading="loading">
    <!-- 统计卡片 -->
    <el-row :gutter="16" class="stat-row">
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-icon blue"><el-icon><UserFilled /></el-icon></div>
          <el-statistic title="总客户数" :value="overview.total_customers ?? 0" />
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-icon orange"><el-icon><TrendCharts /></el-icon></div>
          <el-statistic title="总消耗(元)" :value="overview.total_consumed ?? 0" :precision="2" :formatter="fmtNum" />
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-icon green"><el-icon><Money /></el-icon></div>
          <el-statistic title="总收入(元)" :value="overview.total_revenue ?? 0" :precision="2" :formatter="fmtNum" />
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-icon purple"><el-icon><DataAnalysis /></el-icon></div>
          <el-statistic title="毛利率" :value="overview.gross_margin ?? 0" suffix="%" :precision="2" />
        </el-card>
      </el-col>
    </el-row>

    <!-- 图表区 -->
    <el-row :gutter="16" class="chart-row">
      <el-col :span="12">
        <el-card shadow="hover">
          <template #header><span class="card-title">客户消耗 TOP5</span></template>
          <div ref="barChartRef" class="chart"></div>
        </el-card>
      </el-col>
      <el-col :span="12">
        <el-card shadow="hover">
          <template #header><span class="card-title">收入/成本/毛利趋势</span></template>
          <div ref="lineChartRef" class="chart"></div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 一代统计表格 -->
    <el-card shadow="hover" class="agent-table-card">
      <template #header><span class="card-title">一代维度统计</span></template>
      <el-table :data="agentStats" border stripe size="default" style="width:100%">
        <el-table-column prop="name" label="一代名称" min-width="120" />
        <el-table-column prop="total_credit" label="授信额度" align="right" min-width="110">
          <template #default="{ row }">{{ formatMoney(row.total_credit) }}</template>
        </el-table-column>
        <el-table-column prop="total_consume" label="总消耗" align="right" min-width="110">
          <template #default="{ row }">{{ formatMoney(row.total_consume) }}</template>
        </el-table-column>
        <el-table-column prop="total_rebate" label="返点金额" align="right" min-width="110">
          <template #default="{ row }">{{ formatMoney(row.total_rebate) }}</template>
        </el-table-column>
        <el-table-column prop="total_payable" label="待付款" align="right" min-width="110">
          <template #default="{ row }">{{ formatMoney(row.total_payable) }}</template>
        </el-table-column>
        <el-table-column prop="rebate_rate" label="返点比例" align="center" min-width="80">
          <template #default="{ row }">{{ row.rebate_rate != null ? (row.rebate_rate * 100).toFixed(1) + '%' : '-' }}</template>
        </el-table-column>
      </el-table>
      <el-empty v-if="agentStats.length === 0" description="暂无数据" />
    </el-card>
  </div>
</template>

<script setup>
import { ref, onMounted, nextTick } from 'vue'
import * as echarts from 'echarts'
import { dashboardApi } from '@/api/index.js'
import { UserFilled, TrendCharts, Money, DataAnalysis } from '@element-plus/icons-vue'

const loading = ref(false)
const overview = ref({})
const agentStats = ref([])
const barChartRef = ref(null)
const lineChartRef = ref(null)

const formatMoney = (val) => {
  if (val == null) return '0.00'
  return Number(val).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const fmtNum = (val) => formatMoney(val)

const initBarChart = (data) => {
  const chart = echarts.init(barChartRef.value)
  chart.setOption({
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: data.map(d => d.name),
      axisLabel: { interval: 0, rotate: 15, fontSize: 11 }
    },
    yAxis: { type: 'value', axisLabel: { formatter: v => (v / 10000).toFixed(0) + 'w' } },
    series: [{
      name: '有效消耗',
      type: 'bar',
      data: data.map(d => d.total_consumed),
      itemStyle: { color: '#4096ff', borderRadius: [4, 4, 0, 0] },
      label: { show: true, position: 'top', formatter: p => (p.value / 10000).toFixed(1) + 'w' }
    }],
    grid: { left: 50, right: 20, top: 30, bottom: 50 }
  })
  window.addEventListener('resize', () => chart.resize())
}

const initLineChart = (data) => {
  const chart = echarts.init(lineChartRef.value)
  const months = data.map(d => d.month)
  chart.setOption({
    tooltip: { trigger: 'axis' },
    legend: { data: ['收入', '成本', '毛利'], top: 5 },
    xAxis: { type: 'category', data: months },
    yAxis: { type: 'value', axisLabel: { formatter: v => (v / 10000).toFixed(0) + 'w' } },
    series: [
      { name: '收入', type: 'line', smooth: true, data: data.map(d => d.revenue), itemStyle: { color: '#52c41a' } },
      { name: '成本', type: 'line', smooth: true, data: data.map(d => d.cost), itemStyle: { color: '#ff4d4f' } },
      { name: '毛利', type: 'line', smooth: true, data: data.map(d => d.profit), itemStyle: { color: '#1677ff' }, areaStyle: { opacity: 0.1 } }
    ],
    grid: { left: 55, right: 20, top: 45, bottom: 30 }
  })
  window.addEventListener('resize', () => chart.resize())
}

const loadData = async () => {
  loading.value = true
  try {
    const [ov, custStats, agStats, finStats] = await Promise.allSettled([
      dashboardApi.overview(),
      dashboardApi.customerStats(),
      dashboardApi.agentStats(),
      dashboardApi.financeStats()
    ])
    if (ov.status === 'fulfilled') overview.value = ov.value || {}
    if (agStats.status === 'fulfilled') agentStats.value = Array.isArray(agStats.value) ? agStats.value : []
    await nextTick()
    const customers = custStats.status === 'fulfilled' ? (Array.isArray(custStats.value) ? custStats.value : []) : []
    const finance = finStats.status === 'fulfilled' ? finStats.value : null
    if (barChartRef.value && customers.length > 0) initBarChart(customers.slice(0, 5))
    // financeStats returns a single object, build a simple one-point line chart
    if (lineChartRef.value) {
      const lineData = finance ? [{ month: finance.period || '全部', revenue: finance.revenue || 0, cost: finance.cost || 0, profit: finance.gross_profit || 0 }] : []
      initLineChart(lineData)
    }
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.dashboard { padding: 0 2px; }
.stat-row { margin-bottom: 16px; }
.stat-card { position: relative; padding-bottom: 4px; }
.stat-icon { width: 40px; height: 40px; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-size: 20px; color: #fff; margin-bottom: 8px; }
.stat-icon.blue { background: linear-gradient(135deg, #4096ff, #1677ff); }
.stat-icon.orange { background: linear-gradient(135deg, #ffa940, #fa8c16); }
.stat-icon.green { background: linear-gradient(135deg, #73d13d, #52c41a); }
.stat-icon.purple { background: linear-gradient(135deg, #b37feb, #722ed1); }
.chart-row { margin-bottom: 16px; }
.chart { height: 300px; }
.card-title { font-weight: 600; font-size: 15px; }
.agent-table-card { margin-bottom: 16px; }
</style>
