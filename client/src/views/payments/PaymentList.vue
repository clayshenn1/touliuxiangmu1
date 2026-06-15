<template>
  <div class="page-container">
    <div class="toolbar">
      <el-button type="primary" :icon="Plus" @click="openCreateDialog()">新增流水</el-button>
      <el-select v-model="filterStatus" placeholder="认领状态" clearable style="width:140px" @change="applyFilter">
        <el-option label="未认领" value="unclaimed" />
        <el-option label="已认领" value="claimed" />
      </el-select>
    </div>

    <el-table :data="tableData" v-loading="loading" border stripe style="width:100%">
      <el-table-column prop="receipt_date" label="到账日期" min-width="120" />
      <el-table-column prop="payer_name" label="付款方" min-width="140" show-overflow-tooltip />
      <el-table-column prop="amount" label="金额" align="right" min-width="120">
        <template #default="{ row }">{{ formatMoney(row.amount) }}</template>
      </el-table-column>
      <el-table-column prop="bank_ref" label="銀行流水号" min-width="160" show-overflow-tooltip />
      <el-table-column prop="claim_status" label="认领状态" align="center" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.claim_status === 'claimed' ? 'success' : 'primary'" size="small">
            {{ row.claim_status === 'claimed' ? '已认领' : '未认领' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="claimed_by" label="认领人" min-width="100" />
      <el-table-column prop="claimed_at" label="认领时间" min-width="160" show-overflow-tooltip />
      <el-table-column label="操作" width="100" fixed="right">
        <template #default="{ row }">
          <el-button v-if="row.claim_status !== 'claimed'" link type="primary" @click="openClaimDialog(row)">认领</el-button>
          <span v-else class="op-none">已认领</span>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!loading && tableData.length === 0" description="暂无数据" style="margin:40px 0" />
    <el-pagination v-if="total > pageSize" class="pagination" background layout="total, prev, pager, next"
      :total="total" :page-size="pageSize" v-model:current-page="currentPage" @current-change="applyFilter" />

    <!-- 新增流水对话框 -->
    <el-dialog v-model="createDialogVisible" title="新增到账流水" width="480px" @close="resetCreateForm">
      <el-form ref="createFormRef" :model="createForm" :rules="createRules" label-width="100px">
        <el-form-item label="到账日期" prop="receiptDate">
          <el-date-picker v-model="createForm.receiptDate" type="date" value-format="YYYY-MM-DD" style="width:100%" placeholder="选择日期" />
        </el-form-item>
        <el-form-item label="付款方" prop="payer">
          <el-input v-model="createForm.payer" placeholder="请输入付款方名称" />
        </el-form-item>
        <el-form-item label="金额" prop="amount">
          <el-input-number v-model="createForm.amount" :min="0" :precision="2" :step="1000" style="width:100%" />
        </el-form-item>
        <el-form-item label="银行流水号" prop="bankRef">
          <el-input v-model="createForm.bankRef" placeholder="请输入银行流水号" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="createForm.remark" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleCreate">确定</el-button>
      </template>
    </el-dialog>

    <!-- 认领对话框 -->
    <el-dialog v-model="claimDialogVisible" title="认领流水" width="480px">
      <div class="claim-info">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="付款方">{{ claimTarget?.payer_name }}</el-descriptions-item>
          <el-descriptions-item label="金额">{{ formatMoney(claimTarget?.amount) }}</el-descriptions-item>
          <el-descriptions-item label="到账日期">{{ claimTarget?.receipt_date }}</el-descriptions-item>
          <el-descriptions-item label="流水号">{{ claimTarget?.bank_ref }}</el-descriptions-item>
        </el-descriptions>
      </div>
      <el-form ref="claimFormRef" :model="claimForm" :rules="claimRules" label-width="90px" style="margin-top:16px">
        <el-form-item label="选择客户" prop="customerId">
          <el-select v-model="claimForm.customerId" placeholder="请选择客户" filterable style="width:100%" @change="onCustomerChange">
            <el-option v-for="c in customers" :key="c.id" :label="c.name" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="选择账户" prop="accountId">
          <el-select v-model="claimForm.accountId" placeholder="请先选择客户" filterable style="width:100%" :loading="accountsLoading">
            <el-option v-for="a in customerAccounts" :key="a.id" :label="a.tiktokAccountId" :value="a.id" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="claimDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleClaim">确认认领</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { paymentApi, customerApi, accountApi } from '@/api/index.js'

const loading = ref(false)
const submitting = ref(false)
const accountsLoading = ref(false)
const allData = ref([])
const tableData = ref([])
const customers = ref([])
const customerAccounts = ref([])
const filterStatus = ref('')
const total = ref(0)
const pageSize = ref(20)
const currentPage = ref(1)
const createDialogVisible = ref(false)
const claimDialogVisible = ref(false)
const createFormRef = ref(null)
const claimFormRef = ref(null)
let claimTarget = ref(null)

const createForm = reactive({ receiptDate: '', payer: '', amount: null, bankRef: '', remark: '' })
const claimForm = reactive({ customerId: null, accountId: null })
const createRules = {
  receiptDate: [{ required: true, message: '请选择日期', trigger: 'change' }],
  payer: [{ required: true, message: '请输入付款方', trigger: 'blur' }],
  amount: [{ required: true, message: '请输入金额', trigger: 'blur' }],
  bankRef: [{ required: true, message: '请输入流水号', trigger: 'blur' }],
}
const claimRules = {
  customerId: [{ required: true, message: '请选择客户', trigger: 'change' }],
  accountId: [{ required: true, message: '请选择账户', trigger: 'change' }],
}

const formatMoney = (val) => {
  if (val == null) return '0.00'
  return Number(val).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const loadData = async () => {
  loading.value = true
  try {
    const [paymentsRes, customersRes] = await Promise.allSettled([paymentApi.list(), customerApi.list()])
    if (paymentsRes.status === 'fulfilled') allData.value = Array.isArray(paymentsRes.value) ? paymentsRes.value : (paymentsRes.value?.data || paymentsRes.value?.list || [])
    if (customersRes.status === 'fulfilled') customers.value = Array.isArray(customersRes.value) ? customersRes.value : (customersRes.value?.data || customersRes.value?.list || [])
    applyFilter()
  } finally {
    loading.value = false
  }
}

const applyFilter = () => {
  const s = filterStatus.value
  const filtered = s ? allData.value.filter(r => r.claim_status === s) : allData.value
  total.value = filtered.length
  const start = (currentPage.value - 1) * pageSize.value
  tableData.value = filtered.slice(start, start + pageSize.value)
}

const openCreateDialog = () => {
  Object.assign(createForm, { receiptDate: '', payer: '', amount: null, bankRef: '', remark: '' })
  createDialogVisible.value = true
}

const resetCreateForm = () => createFormRef.value?.resetFields()

const handleCreate = async () => {
  const valid = await createFormRef.value?.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    await paymentApi.create({ receipt_date: createForm.receiptDate, payer_name: createForm.payer, amount: createForm.amount, bank_ref: createForm.bankRef })
    ElMessage.success('流水新增成功')
    createDialogVisible.value = false
    loadData()
  } finally {
    submitting.value = false
  }
}

const openClaimDialog = (row) => {
  claimTarget.value = row
  Object.assign(claimForm, { customerId: null, accountId: null })
  customerAccounts.value = []
  claimDialogVisible.value = true
}

const onCustomerChange = async (customerId) => {
  claimForm.accountId = null
  customerAccounts.value = []
  if (!customerId) return
  accountsLoading.value = true
  try {
    const res = await customerApi.getAccounts(customerId)
    customerAccounts.value = Array.isArray(res) ? res : (res.data || res.list || [])
  } finally {
    accountsLoading.value = false
  }
}

const handleClaim = async () => {
  const valid = await claimFormRef.value?.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    await paymentApi.claim(claimTarget.value.id, { customer_id: claimForm.customerId, account_id: claimForm.accountId })
    ElMessage.success('认领成功')
    claimDialogVisible.value = false
    loadData()
  } finally {
    submitting.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.page-container { padding: 0; }
.toolbar { display: flex; gap: 12px; margin-bottom: 16px; align-items: center; }
.pagination { margin-top: 16px; justify-content: flex-end; }
.op-none { color: #bbb; font-size: 13px; }
.claim-info { margin-bottom: 8px; }
</style>
