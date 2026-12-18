import { Router } from 'express'
import { requireAuth } from '../middleware/requireAuth.js'
import { requireFeature } from '../middleware/requireFeature.js'
import { getMyAccounts,
    getInventory,
    getAccountOrders,
    getOrderLines,
    placeOrder
 } from './controllers/warehouse/regular-user.js'

import { getManagedOrders,
    getManagedOrderLines,
    approveOrder,
    rejectOrder,
    deliverOrder,
    closeOrder,
    editOrderLine,
 } from './controllers/warehouse/manager-orders.js'

 import {
    getManagedAccounts,
    createAccount,
    updateAccount,
    deleteAccount,
    getAccountPeople,
    updateAccountPeople,
    getAccountBudgets,
    setAccountBudget,
    searchUsers
 } from './controllers/warehouse/manager-accounts.js'

 import { getManagedStock,
      updateStockItem,
      adjustStock,
      restoreStockItem,
      removeStockItem,
      createStockItem,
 } from './controllers/warehouse/manager-stock.js'



const router = Router()

router.get('/accounts', requireAuth, getMyAccounts);
router.get('/items', requireAuth, getInventory);
router.get('/accounts/:accountId/orders', requireAuth, getAccountOrders);
router.get('/orders/:orderId/lines', requireAuth, getOrderLines);
router.post('/accounts/:accountId/orders', requireAuth, placeOrder);


router.use('/manage', requireAuth, requireFeature('warehouse-accounts-manager'));

router.get('/manage/orders', getManagedOrders);
router.get('/manage/orders/:orderId/lines', getManagedOrderLines);
router.post('/manage/orders/:orderId/approve', approveOrder);
router.post('/manage/orders/:orderId/reject', rejectOrder);
router.post('/manage/orders/:orderId/deliver', deliverOrder);
router.post('/manage/orders/:orderId/close', closeOrder);
router.put('/manage/orders/:orderId/lines/:lineId', editOrderLine)

router.get('/manage/accounts', getManagedAccounts)
router.post('/manage/accounts', createAccount)
router.put('/manage/accounts/:id', updateAccount)
router.delete('/manage/accounts/:id', deleteAccount)
router.get('/manage/accounts/:id/people', getAccountPeople)
router.put('/manage/accounts/:id/people', updateAccountPeople)
router.get('/manage/accounts/:id/budgets', getAccountBudgets)
router.put('/manage/accounts/:id/budgets/:year', setAccountBudget)
router.get('/manage/users', searchUsers)

router.use('/manage-stock', requireAuth, requireFeature('warehouse-stock-manager'))
router.get('/manage-stock/items', getManagedStock)
router.put('/manage-stock/items/:itemId', updateStockItem)
router.put('/manage-stock/items/:itemId/stock', adjustStock)
router.post('/manage-stock/items/:itemId/restore', restoreStockItem)
router.delete('/manage-stock/items/:itemId', removeStockItem)
router.post('/manage-stock/items', createStockItem)

export default router
