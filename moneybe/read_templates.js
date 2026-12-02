const ExcelJS = require('exceljs');
const path = require('path');

async function readTemplates() {
  const filePath = path.join(__dirname, '../moneyspot/src/assets/icons png/templates_2026-09-03.xlsx');
  console.log(`Reading from ${filePath}`);
  
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    
    const worksheet = workbook.worksheets[0];
    worksheet.eachRow((row, rowNumber) => {
      console.log(`Row ${rowNumber}:`, row.values);
    });
  } catch (error) {
    console.error('Error reading Excel file:', error.message);
  }
}

readTemplates();
