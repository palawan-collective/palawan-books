# Azarraga Glass & Aluminum Demo Guide

This document provides testing instructions for the Azarraga Glass & Aluminum demo organization.

## Quick Links

- **Open the demo**: <https://glass.merqato.digital> (or the **OPEN DEMO** button on the home page)
- **No login needed**: the demo signs in automatically and opens the Azarraga Glass workspace. Clients never type an email or password.
- **Staff only**: append `?manual=1` to `/sign-in` to show the account form (for switching between demo staff roles).
- **Demo API key**: (shown once, keep it if you want to test the API)

## Organization Details

- **Name**: Azarraga Glass & Aluminum
- **Slug**: `azarraga-glass`
- **Country**: Philippines
- **Business Type**: Glass & aluminum fabrication and installation
- **VAT Registered**: Yes
- **Tax Type**: VAT 12%

## Key Features to Test

### 1. Dashboard
- Check the financial dashboard for opening balances
- Verify VAT report shows correct data

### 2. Products & Inventory
- Browse products: Jalouplus jalousie windows, frameless shower enclosures
- View stock items: glass, aluminum profiles, hardware

### 3. Customers
- `cust-whitestone`: Whitestone Construction (PO 6300000071)
- `cust-tagumpay`: Tagumpay Materials (PO 97043)

### 4. Suppliers
- `alu-distributor`: Aluminum extrusions supplier
- `glass-plant`: Tempered glass supplier
- `hardware-supplier`: Fittings and hardware

### 5. Invoices
- Tagumpay PO 97043 for TARA HOSTEL shower enclosures (₱3.17M total)
- 50% deposit received on installation

### 6. Bank Accounts
- Bank Current
- Bank Savings
- GCash Wallet
- Maya Wallet

## Data Summary

```
fiscalYears: 2
bankAccounts: 7
contacts: 31
sellableItems: 54
stockItems: 34
fixedAssets: 12
boms: 13
journalEntries: 55
salesReceipts: 10
bills: 40
invoices: 2
periodLocks: 1
```

## Running the Seed

```bash
SUSI_DEMO_LOGIN=1 SUSI_DEMO_PASSWORD=5309 SUSI_DEMO_ORG_SLUG=azarraga-glass \
  pnpm exec tsx --env-file=.env.azarraga scripts/seed-azarraga.ts
```

## Notes

- This is MOCK data for demo purposes only
- Opening inventory: ₱1,116,380
- Owner capital: ₱35,000
- VAT-registered with BIR/2550Q compliance