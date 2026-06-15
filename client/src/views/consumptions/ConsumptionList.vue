<template>
  <div class="page-container">
    <!-- 顶部操作栏 + 筛选 -->
    <div class="toolbar">
      <el-button type="primary" :icon="Plus" @click="openCreateDialog()">手动录入</el-button>
      <el-select v-model="filterAccountId" placeholder="按账户筛选" clearable filterable style="width:200px" @change="applyFilter">
        <el-option v-for="a in accounts" :key="a.id" :label="a.tiktokAccountId" :value="a.id" />
      </el-select>
      <el-date-picker v-model="filterDateRange" type="daterange" value-format="YYYY-MM-DD"
        range-separator="至" start-placeholder="开始日期" end-placeholder="结束日期" style="width:260px"
        @change="applyFilter" />
    </div>

    <el-table :data="tableData" v-loading="loading" border stripe style="width:100%">
      <el-table-column prop="account_id" label="账户" min-width="200">
        <template #default="{ row }">{{ row.customer_name ? row.customer_name + ' / ' + (row.tiktok_account_id || row.account_id) : (row.tiktok_account_id || row.account_id) }}</template>
      </el-table-column>
      <el-table-column prop="consume_date" label="消耗日期" min-width="120" />
      <el-table-column prop="total_consume" label="总消耗" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.total_consume) }}</template>
      </el-table-column>
      <el-table-column prop="gift_amount" label="赠金" align="right" min-width="100">
        <template #default="{ row }">{{ formatMoney(row.gift_amount) }}</template>
      </el-table-column>
      <el-table-column label="有效消耗" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.valid_consume) }}</template>
      </el-table-column>
      <el-table-column prop="input_method" label="录入方式" align="center" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.input_method === 'manual' ? 'info' : 'success'" size="small">
            {{ row.input_method === 'manual' ? '手动' : row.input_method === 'batch' ? '批量导入' : row.input_method || '-' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="reconcile_status" label="对账状态" align="center" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.reconcile_status === 'matched' ? 'success' : row.reconcile_status === 'unmatched' ? 'warning' : 'info'" size="small">
            {{ reconcileLabel(row.reconcile_status) }}
          </el-tag>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!loading && tableData.length === 0" description="暂无数据" style="margin:40px 0" />
    <el-pagination v-if="total > pageSize" class="pagination" background layout="total, prev, pager, next"
      :total="total" :page-size="pageSize" v-model:current-page="currentPage" @current-change="applyFilter" />

    <!-- 手动录入对话框 -->
    <el-dialog v-model="createDialogVisible" title="手动录入消耗" width="480px" @close="resetForm">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="选择账户" prop="accountId">
          <el-select v-model="form.accountId" placeholder="请选择账户" filterable style="width:100%">
            <el-option v-for="a in accounts" :key="a.id" :label="a.tiktokAccountId" :value="a.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="消耗日期" prop="consumptionDate">
          <el-date-picker v-model="form.consumptionDate" type="date" value-format="YYYY-MM-DD" style="width:100%" placeholder="选择日期" />
        </el-form-item>
        <el-form-item label="总消耗" prop="totalConsumption">
          <el-input-number v-model="form.totalConsumption" :min="0" :precision="2" :step="100" style="width:100%" @change="calcEffective" />
        </el-form-item>
        <el-form-item label="赠金" prop="giftAmount">
          <el-input-number v-model="form.giftAmount" :min="0" :precision="2" :step="10" style="width:100%" @change="calcEffective" />
        </el-form-item>
        <el-form-item label="有效消耗">
          <el-input :value="formatMoney(effectiveConsumption)" disabled style="width:100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleCreate">确定录入</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { consumptionApi, accountApi } from '@/api/index.js'

const loading = ref(false)
const submitting = ref(false)
const allData = ref([])
const tableData = ref([])
const accounts = ref([])
const filterAccountId = ref(null)
const filterDateRange = ref(null)
const total = ref(0)
const pageSize = ref(20)
const currentPage = ref(1)
const createDialogVisible = ref(false)
const formRef = ref(null)

const form = reactive({ accountId: null, consumptionDate: '', totalConsumption: null, giftAmount: 0 })
const rules = {
  accountId: [{ required: true, message: '请选择账户', trigger: 'change' }],
  consumptionDate: [{ required: true, message: '请选择日期', trigger: 'change' }],
  totalConsumption: [{ required: true, message: '请输入总消耗', trigger: 'blur' }],
}

const effectiveConsumption = computed(() => (form.totalConsumption || 0) - (form.giftAmount || 0))
const calcEffective = () => {}

const formatMoney = (val) => {
  if (val == null) return '0.00'
  return Number(val).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const reconcileLabel = (s) => ({ matched: '已匹配', unmatched: '未匹配', pending: '待对账' }[s] || (s || '未对账'))

const loadData = async () => {
  loading.value = true
  try {
    const [consRes, accRes] = await Promise.allSettled([consumptionApi.list(), accountApi.list()])
    if (consRes.status === 'fulfilled') allData.value = Array.isArray(consRes.value) ? consRes.value : (consRes.value?.data || consRes.value?.list || [])
    if (accRes.status === 'fulfilled') accounts.value = Array.isArray(accRes.value) ? accRes.value : (accRes.value?.data || accRes.value?.list || [])
    applyFilter()
  } finally {
    loading.value = false
  }
}

const applyFilter = () => {
  let filtered = allData.value
  if (filterAccountId.value) filtered = filtered.filter(r => r.account_id === filterAccountId.value)
  if (filterDateRange.value && filterDateRange.value[0]) {
    const [start, end] = filterDateRange.value
    filtered = filtered.filter(r => r.consume_date >= start && r.consume_date <= end)
  }
  total.value = filtered.length
  const s = (currentPage.value - 1) * pageSize.value
  tableData.value = filtered.slice(s, s + pageSize.value)
}

const openCreateDialog = () => {
  Object.assign(form, { accountId: null, consumptionDate: '', totalConsumption: null, giftAmount: 0 })
  createDialogVisible.value = true
}

const resetForm = () => formRef.value?.resetFields()

const handleCreate = async () => {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    await consumptionApi.create({ account_id: form.accountId, consume_date: form.consumptionDate, total_consume: form.totalConsumption, gift_amount: form.giftAmount || 0 })
    ElMessage.success('录入成功')
    createDialogVisible.value = false
    loadData()
  } finally {
    submitting.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.page-container { padding: 0; }
.toolbar { display: flex; gap: 12px; margin-bottom: 16px; align-items: center; flex-wrap: wrap; }
.pagination { margin-top: 16px; justify-content: flex-end; }
</style>
