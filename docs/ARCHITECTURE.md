# Architecture, Database & Role Documentation

## 1. Firestore Collections
- `users/{uid}`: User profiles (`role`: `'admin' | 'manager' | 'worker'`, `departmentId`, `permissions`, `active`).
- `customers/{id}`: CRM accounts (`Retailer`, `Wholesaler`, `Distributor`, `Other`), GSTIN, and lifetime balance summaries.
- `products/{id}` & `productCategories/{id}`: Product catalogue with retail, wholesale, and internal cost fields.
- `publicCatalogue/{id}`: Public-safe projection excluding `estimatedCostPrice` and `wholesalePrice`.
- `orders/{id}` & `orderItems/{id}`: Multi-item mattress orders with sequential `orderNumber`, production stage, payment status, and worker assignments.
- `departments/{id}`: Default (`Cutting`, `Stitching`, `Packing`, `Quality Control`, `Dispatch`) and custom departments.
- `productionHistory/{id}`: Immutable audit log of every stage transition with timestamp, actor UID, and override flag.
- `payments/{id}` & `receipts/{id}`: Idempotent payment/refund records and sequentially numbered documents (`payment_receipt`, `order_confirmation`, `packing_slip`).
- `inventory/{id}` & `inventoryTransactions/{id}`: Raw materials (`Foam`, `Fabric`, `Accessories`, `Packaging Material`, `Other Raw Materials`) updated via atomic transactions.
- `expenses/{id}`, `suppliers/{id}`, `purchases/{id}`, `notifications/{id}`, `activityLogs/{id}`, `businessSettings/default`.

## 2. Role-Based Access Control (RBAC)
- **Admin**: Full access to Android Admin App and Desktop Admin Mode, including financials, payments, customer balances, worker creation, and business settings.
- **Manager**: Operational order, production, and worker oversight without modifying financial totals or business settings.
- **Worker**: Restricted to Desktop Worker Mode (`My Dashboard`, `My Assigned Orders`, `Urgent Orders`, `In Progress`, `Completed`, `Packing Slips`, `My Work History`). Cannot access financial reports, customer payment records, or business settings, and cannot skip production stages without manager override.
