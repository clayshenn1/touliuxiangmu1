<template>
  <div class="page-container">
    <!-- 顶部操作栏 -->
    <div class="toolbar">
      <el-button type="primary" :icon="Plus" @click="openDialog()">新增客户</el-button>
      <el-input v-model="searchText" placeholder="搜索客户名称/商务" clearable style="width:220px" @input="handleSearch">
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
    </div>

    <!-- 表格 -->
    <el-table :data="tableData" v-loading="loading" border stripe style="width:100%" row-key="id"
      @expand-change="handleExpandChange">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="account-expand" v-loading="row._accountsLoading">
            <div v-if="row._accounts && row._accounts.length">
              <el-table :data="row._accounts" border size="small" style="width:100%">
                <el-table-column prop="tiktok_account_id" label="TikTok账户ID" min-width="160" />
                <el-table-column prop="agent_name" label="关联一代" min-width="120" />
                <el-table-column prop="rebate_rate" label="返点比例" align="center" min-width="90">
                  <template #default="{ row: ar }">{{ ar.rebate_rate != null ? (ar.rebate_rate * 100).toFixed(1) + '%' : '-' }}</template>
                </el-table-column>
                <el-table-column prop="total_credit" label="总额度" align="right" min-width="110">
                  <template #default="{ row: ar }">{{ formatMoney(ar.total_credit) }}</template>
                </el-table-column>
                <el-table-column prop="consumed" label="已消耗" align="right" min-width="110">
                  <template #default="{ row: ar }">{{ formatMoney(ar.consumed) }}</template>
                </el-table-column>
                <el-table-column label="剩余额度" align="right" min-width="110">
                  <template #default="{ row: ar }">{{ formatMoney(ar.remaining_credit) }}</template>
                </el-table-column>
                <el-table-column prop="status" label="状态" align="center" min-width="80">
                  <template #default="{ row: ar }">
                    <el-tag :type="ar.status === 'active' ? 'success' : ar.status === 'sealed' ? 'danger' : 'info'" size="small">
                      {{ ar.status === 'active' ? '正常' : ar.status === 'sealed' ? '已封户' : ar.status }}
                    </el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="操作" width="100" fixed="right">
                  <template #default="{ row: ar }">
                    <el-button v-if="ar.status === 'active'" link type="danger" size="small" @click="handleSealAccount(ar, row)">封户</el-button>
                  </template>
                </el-table-column>
              </el-table>
            </div>
            <el-empty v-else-if="!row._accountsLoading" description="暂无账户" />
          </div>
        </template>
      </el-table-column>
      <el-table-column prop="name" label="客户名称" min-width="140">
        <template #default="{ row }">
          <el-button link type="primary">{{ row.name }}</el-button>
        </template>
      </el-table-column>
      <el-table-column prop="bindSales" label="对接商务" min-width="100" />
      <el-table-column prop="status" label="状态" align="center" min-width="90">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : 'info'" size="small">
            {{ row.status === 'active' ? '正常' : row.status || '-' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="account_count" label="账户数" align="center" min-width="80" />
      <el-table-column label="操作" width="150" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" :icon="Edit" @click.stop="openDialog(row)">编辑</el-button>
          <el-button link type="danger" :icon="Delete" @click.stop="handleDelete(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
    <el-empty v-if="!loading && tableData.length === 0" description="暂无数据" style="margin:40px 0" />
    <el-pagination v-if="total > pageSize" class="pagination" background layout="total, prev, pager, next"
      :total="total" :page-size="pageSize" v-model:current-page="currentPage" @current-change="applySearch" />

    <!-- 新增/编辑对话框 -->
    <el-dialog v-model="dialogVisible" :title="isEdit ? '编辑客户' : '新增客户'" width="480px" @close="resetForm">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="客户名称" prop="name">
          <el-input v-model="form.name" placeholder="请输入客户名称" />
        </el-form-item>
        <el-form-item label="对接商务" prop="contactBusiness">
          <el-input v-model="form.contactBusiness" placeholder="请输入对接商务" />
        </el-form-item>
        <el-form-item label="状态" prop="status">
          <el-select v-model="form.status" style="width:100%">
            <el-option label="正常" value="active" />
            <el-option label="停用" value="inactive" />
          </el-select>
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" placeholder="备注信息" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search, Edit, Delete } from '@element-plus/icons-vue'
import { customerApi, accountApi } from '@/api/index.js'

const loading = ref(false)
const submitting = ref(false)
const allData = ref([])
const tableData = ref([])
const searchText = ref('')
const total = ref(0)
const pageSize = ref(20)
const currentPage = ref(1)
const dialogVisible = ref(false)
const isEdit = ref(false)
const formRef = ref(null)

const form = reactive({ name: '', contactBusiness: '', status: 'active', remark: '' })
const rules = {
  name: [{ required: true, message: '请输入客户名称', trigger: 'blur' }],
  contactBusiness: [{ required: true, message: '请输入对接商务', trigger: 'blur' }],
}
let editId = null

const formatMoney = (val) => {
  if (val == null) return '0.00'
  return Number(val).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const loadData = async () => {
  loading.value = true
  try {
    const res = await customerApi.list()
    allData.value = Array.isArray(res) ? res : (res.data || res.list || [])
    applySearch()
  } finally {
    loading.value = false
  }
}

const applySearch = () => {
  const kw = searchText.value.trim().toLowerCase()
  const filtered = kw
    ? allData.value.filter(r => (r.name || '').toLowerCase().includes(kw) || (r.bindSales || '').toLowerCase().includes(kw))
    : allData.value
  total.value = filtered.length
  const start = (currentPage.value - 1) * pageSize.value
  tableData.value = filtered.slice(start, start + pageSize.value)
}

const handleSearch = () => {
  currentPage.value = 1
  applySearch()
}

const handleExpandChange = async (row, expanded) => {
  if (!expanded) return
  if (row._accounts) return
  row._accountsLoading = true
  try {
    const res = await customerApi.getAccounts(row.id)
    row._accounts = Array.isArray(res) ? res : (res.data || res.list || [])
  } finally {
    row._accountsLoading = false
  }
}

const handleSealAccount = async (account, customer) => {
  await ElMessageBox.confirm(`确定封户账户「${account.tiktok_account_id}」吗？封户后将无法使用。`, '警告', { type: 'warning' })
  await accountApi.seal(account.id, { reason: '手动封户' })
  ElMessage.success('封户成功')
  customer._accounts = null
  handleExpandChange(customer, true)
}

const openDialog = (row = null) => {
  isEdit.value = !!row
  editId = row ? row.id : null
  if (row) {
    Object.assign(form, { name: row.name, contactBusiness: row.bindSales, status: row.status || 'active', remark: row.remark || '' })
  } else {
    Object.assign(form, { name: '', contactBusiness: '', status: 'active', remark: '' })
  }
  dialogVisible.value = true
}

const resetForm = () => formRef.value?.resetFields()

const handleSubmit = async () => {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    if (isEdit.value) {
      await customerApi.update(editId, { name: form.name, bindSales: form.contactBusiness, status: form.status })
      ElMessage.success('编辑成功')
    } else {
      await customerApi.create({ name: form.name, bindSales: form.contactBusiness, status: form.status })
      ElMessage.success('新增成功')
    }
    dialogVisible.value = false
    loadData()
  } finally {
    submitting.value = false
  }
}

const handleDelete = async (row) => {
  await ElMessageBox.confirm(`确定删除客户「${row.name}」吗？`, '提示', { type: 'warning' })
  await customerApi.delete(row.id)
  ElMessage.success('删除成功')
  loadData()
}

onMounted(loadData)
</script>

<style scoped>
.page-container { padding: 0; }
.toolbar { display: flex; gap: 12px; margin-bottom: 16px; align-items: center; }
.pagination { margin-top: 16px; justify-content: flex-end; }
.account-expand { padding: 12px 24px 12px 40px; background: #f9fafb; }
</style>
