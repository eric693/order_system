const sqlite3 = require('sqlite3').verbose();

const db = new sqlite3.Database('./restaurant.db');

// 示範商品數據
const sampleProducts = [
  // 主餐
  {
    name: '經典牛肉漢堡',
    description: '100% 純牛肉，新鮮蔬菜，特製醬料',
    price: 180,
    category: '主餐',
    image: null
  },
  {
    name: '香雞排套餐',
    description: '酥脆外皮，多汁雞肉，附薯條飲料',
    price: 150,
    category: '主餐',
    image: null
  },
  {
    name: '海鮮義大利麵',
    description: '新鮮海鮮，奶油白醬，現煮麵條',
    price: 220,
    category: '主餐',
    image: null
  },
  {
    name: '招牌牛排飯',
    description: '嫩煎牛排，特製醬汁，香Q米飯',
    price: 280,
    category: '主餐',
    image: null
  },
  
  // 小吃
  {
    name: '黃金薯條',
    description: '金黃酥脆的馬鈴薯薯條',
    price: 60,
    category: '小吃',
    image: null
  },
  {
    name: '雞塊（6塊）',
    description: '香酥多汁的雞塊，附醬料',
    price: 80,
    category: '小吃',
    image: null
  },
  {
    name: '酥炸洋蔥圈',
    description: '酥脆的洋蔥圈，特調沾醬',
    price: 70,
    category: '小吃',
    image: null
  },
  {
    name: '起司薯球',
    description: '香濃起司內餡，酥脆外皮',
    price: 85,
    category: '小吃',
    image: null
  },
  
  // 飲料
  {
    name: '珍珠奶茶',
    description: '香濃奶茶搭配 Q 彈珍珠',
    price: 65,
    category: '飲料',
    image: null
  },
  {
    name: '檸檬紅茶',
    description: '清爽解渴的檸檬紅茶',
    price: 50,
    category: '飲料',
    image: null
  },
  {
    name: '冰拿鐵',
    description: '濃郁咖啡配上滑順鮮奶',
    price: 85,
    category: '飲料',
    image: null
  },
  {
    name: '芒果冰沙',
    description: '新鮮芒果打成綿密冰沙',
    price: 90,
    category: '飲料',
    image: null
  },
  
  // 甜點
  {
    name: '提拉米蘇',
    description: '經典義式甜點，入口即化',
    price: 95,
    category: '甜點',
    image: null
  },
  {
    name: '巧克力蛋糕',
    description: '濃郁巧克力，甜蜜滋味',
    price: 85,
    category: '甜點',
    image: null
  },
  {
    name: '冰淇淋聖代',
    description: '香草冰淇淋配新鮮水果',
    price: 75,
    category: '甜點',
    image: null
  },
  {
    name: '布朗尼',
    description: '濃郁巧克力布朗尼配冰淇淋',
    price: 80,
    category: '甜點',
    image: null
  }
];

console.log('========================================');
console.log('🚀 開始初始化示範數據...');
console.log('========================================');
console.log('');

db.serialize(() => {
  // 檢查是否已有數據
  db.get('SELECT COUNT(*) as count FROM products', (err, row) => {
    if (err) {
      console.error('❌ 錯誤:', err);
      return;
    }

    if (row.count > 0) {
      console.log('⚠️  資料庫已有數據，跳過初始化');
      console.log(`   目前有 ${row.count} 個商品`);
      console.log('');
      console.log('如果要重新初始化，請先刪除 restaurant.db 檔案');
      console.log('');
      db.close();
      return;
    }

    console.log('📦 插入示範商品數據...');
    console.log('');

    const stmt = db.prepare('INSERT INTO products (name, description, price, category, image) VALUES (?, ?, ?, ?, ?)');

    sampleProducts.forEach((product, index) => {
      stmt.run(product.name, product.description, product.price, product.category, product.image, (err) => {
        if (err) {
          console.error(`❌ 插入商品失敗: ${product.name}`, err);
        } else {
          console.log(`✅ [${index + 1}/${sampleProducts.length}] ${product.name} (${product.category}) - NT$ ${product.price}`);
        }
      });
    });

    stmt.finalize(() => {
      console.log('');
      console.log('========================================');
      console.log('✨ 示範數據初始化完成！');
      console.log('========================================');
      console.log('');
      console.log('📊 已新增以下數據：');
      console.log(`   - 主餐: 4 項`);
      console.log(`   - 小吃: 4 項`);
      console.log(`   - 飲料: 4 項`);
      console.log(`   - 甜點: 4 項`);
      console.log(`   總計: ${sampleProducts.length} 項商品`);
      console.log('');
      console.log('🎉 您現在可以重新整理網頁查看商品了！');
      console.log('   顧客端：http://localhost:3001');
      console.log('   管理後台：http://localhost:3001/admin.html');
      console.log('');
      
      db.close();
    });
  });
});