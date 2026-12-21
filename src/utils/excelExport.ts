import type ExcelJSType from 'exceljs';
import { CartItem } from '../types';
import { getFormattedDate } from './helpers';

export interface ProtectedExcelOptions {
  customerName: string;
  customerPhone: string;
  customerNote: string;
  catalogTitle?: string;
  cart: CartItem[];
  getItemPrice: (item: CartItem) => number;
  getItemTierLabel: (item: CartItem) => string;
  lockSheet?: boolean;
  password?: string;
}

async function loadExcelJS(): Promise<typeof ExcelJSType> {
  const mod = (await import('exceljs')) as unknown as {
    default?: typeof ExcelJSType;
    Workbook?: typeof ExcelJSType.Workbook;
  };
  if (mod && typeof mod.Workbook === 'function') {
    return mod as unknown as typeof ExcelJSType;
  }
  if (mod?.default && typeof mod.default.Workbook === 'function') {
    return mod.default;
  }
  const win = typeof window !== 'undefined' ? (window as unknown as { ExcelJS?: typeof ExcelJSType }) : undefined;
  if (win?.ExcelJS && typeof win.ExcelJS.Workbook === 'function') {
    return win.ExcelJS;
  }
  throw new Error('Modul Excel gagal dimuat di browser.');
}

export async function downloadOrderExcel(options: ProtectedExcelOptions): Promise<void> {
  const {
    customerName,
    customerPhone,
    customerNote,
    catalogTitle,
    cart,
    getItemPrice,
    getItemTierLabel,
    lockSheet = false,
    password = '0000',
  } = options;

  const ExcelJS = await loadExcelJS();
  const safeCustomerName = customerName.trim() || 'Pelanggan';
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Global Mart';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Pesanan', {
    views: [{ showGridLines: true }],
  });

  // Columns definition
  sheet.columns = [
    { key: 'no', width: 6 },
    { key: 'sku', width: 16 },
    { key: 'nama', width: 42 },
    { key: 'unit', width: 10 },
    { key: 'qty', width: 10 },
    { key: 'tier', width: 18 },
    { key: 'harga', width: 16 },
    { key: 'total', width: 18 },
    { key: 'catatan', width: 28 },
  ];

  // Title Row
  sheet.mergeCells('A1:I1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = catalogTitle
    ? `PESANAN GLOBAL MART - ${catalogTitle.toUpperCase()}`
    : 'PESANAN GLOBAL MART';
  titleCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0C4CA3' },
  };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(1).height = 28;

  // Customer info rows
  const infoRows: [string, string][] = [
    ['Tanggal', getFormattedDate()],
    ['Nama Customer', safeCustomerName],
  ];
  if (customerPhone.trim()) infoRows.push(['No. WhatsApp', customerPhone.trim()]);
  if (customerNote.trim()) infoRows.push(['Catatan Umum', customerNote.trim()]);

  let rowIdx = 3;
  for (const [label, val] of infoRows) {
    const labelCell = sheet.getCell(`A${rowIdx}`);
    sheet.mergeCells(`A${rowIdx}:B${rowIdx}`);
    labelCell.value = label;
    labelCell.font = { bold: true, size: 10, color: { argb: 'FF334155' } };

    sheet.mergeCells(`C${rowIdx}:I${rowIdx}`);
    const valCell = sheet.getCell(`C${rowIdx}`);
    valCell.value = val;
    valCell.font = { size: 10, color: { argb: 'FF0F172A' } };
    rowIdx++;
  }

  rowIdx++; // Blank row before table

  // Table header
  const headerRowNumber = rowIdx;
  const headers = ['No', 'SKU', 'Nama Produk', 'Unit', 'Qty', 'Tipe Harga', 'Harga Satuan', 'Subtotal', 'Catatan Item'];
  const headerRow = sheet.getRow(headerRowNumber);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFACC15' },
    };
    cell.alignment = { vertical: 'middle', horizontal: i === 0 || i === 3 || i === 4 ? 'center' : 'left' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
  headerRow.height = 24;

  // Data rows
  rowIdx++;
  const firstDataRow = rowIdx;
  cart.forEach((item, idx) => {
    const price = getItemPrice(item);
    const r = sheet.getRow(rowIdx);
    r.getCell(1).value = idx + 1;
    r.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

    r.getCell(2).value = item.product.sku;
    r.getCell(3).value = item.product.nama;
    r.getCell(4).value = item.product.unit || '-';
    r.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };

    r.getCell(5).value = item.qty;
    r.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
    r.getCell(5).numFmt = '#,##0';

    r.getCell(6).value = getItemTierLabel(item);
    r.getCell(6).alignment = { horizontal: 'center', vertical: 'middle' };

    r.getCell(7).value = price;
    r.getCell(7).numFmt = '"Rp "#,##0';
    r.getCell(7).alignment = { horizontal: 'right', vertical: 'middle' };

    r.getCell(8).value = {
      formula: `E${rowIdx}*G${rowIdx}`,
      result: item.qty * price,
    };
    r.getCell(8).numFmt = '"Rp "#,##0';
    r.getCell(8).font = { bold: true };
    r.getCell(8).alignment = { horizontal: 'right', vertical: 'middle' };

    r.getCell(9).value = item.note || '';

    for (let col = 1; col <= 9; col++) {
      const cell = r.getCell(col);
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      if (lockSheet) {
        cell.protection = { locked: true };
      }
    }
    rowIdx++;
  });

  const lastDataRow = Math.max(firstDataRow, rowIdx - 1);

  // Grand Total row
  sheet.mergeCells(`A${rowIdx}:G${rowIdx}`);
  const totalLabelCell = sheet.getCell(`A${rowIdx}`);
  totalLabelCell.value = `GRAND TOTAL (${cart.length} SKU)`;
  totalLabelCell.font = { bold: true, size: 11, color: { argb: 'FF0F172A' } };
  totalLabelCell.alignment = { horizontal: 'right', vertical: 'middle' };

  const grandTotalVal = cart.reduce((sum, item) => sum + getItemPrice(item) * item.qty, 0);
  const totalValCell = sheet.getCell(`H${rowIdx}`);
  totalValCell.value = {
    formula: `SUM(H${firstDataRow}:H${lastDataRow})`,
    result: grandTotalVal,
  };
  totalValCell.numFmt = '"Rp "#,##0';
  totalValCell.font = { bold: true, size: 11, color: { argb: 'FF0C4CA3' } };
  totalValCell.alignment = { horizontal: 'right', vertical: 'middle' };

  for (let col = 1; col <= 9; col++) {
    const c = sheet.getCell(rowIdx, col);
    c.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF1F5F9' },
    };
    c.border = {
      top: { style: 'medium', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'medium', color: { argb: 'FF94A3B8' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  }
  sheet.getRow(rowIdx).height = 24;

  // Lock worksheet with password (default: 0000) for buyer downloads
  if (lockSheet) {
    const safePassword = (password || '0000').trim() || '0000';
    // Ensure all cells are marked locked
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        cell.protection = { locked: true };
      });
    });

    await sheet.protect(safePassword, {
      selectLockedCells: true,
      selectUnlockedCells: true,
      formatCells: false,
      formatColumns: false,
      formatRows: false,
      insertColumns: false,
      insertRows: false,
      insertHyperlinks: false,
      deleteColumns: false,
      deleteRows: false,
      sort: false,
      autoFilter: false,
      pivotTables: false,
      objects: false,
      scenarios: false,
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const lockSuffix = lockSheet ? '_Terkunci' : '';
  link.download = `Pesanan_${safeCustomerName.replace(/[^a-zA-Z0-9]/g, '_')}${lockSuffix}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
