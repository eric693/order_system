const express = require('express');
const multer = require('multer');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const cors = require('cors');
const crypto = require('crypto');
const axios = require('axios');

const app = express();
const PORT = 3001;

// 中間件設置
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static('uploads'));
app.use(express.static('public'));

// 資料庫初始化
const db = new sqlite3.Database('./restaurant.db', (err) => {
  if (err) {
    console.error('資料庫連接錯誤:', err);
  } else {
    console.log('資料庫連接成功');
    initDatabase();
  }
});

// 初始化資料庫表格
function initDatabase() {
  db.run(`CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    price REAL NOT NULL,
    category TEXT,
    image TEXT,
    available INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_address TEXT,
    total_amount REAL NOT NULL,
    status TEXT DEFAULT 'pending',
    payment_status TEXT DEFAULT 'unpaid',
    transaction_id TEXT,
    line_pay_transaction_id TEXT,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    price REAL NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders (id),
    FOREIGN KEY (product_id) REFERENCES products (id)
  )`);
}

// 圖片上傳設置
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    const filetypes = /jpeg|jpg|png|gif|webp/;
    const mimetype = filetypes.test(file.mimetype);
    const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
    if (mimetype && extname) {
      return cb(null, true);
    }
    cb(new Error('只允許上傳圖片檔案！'));
  }
});

// LINE Pay 設定（請替換為你的真實憑證）
const LINE_PAY_CONFIG = {
  channelId: 'YOUR_CHANNEL_ID', // 請替換為你的 Channel ID
  channelSecret: 'YOUR_CHANNEL_SECRET', // 請替換為你的 Channel Secret
  env: 'sandbox', // 'sandbox' 或 'production'
};

const LINE_PAY_API = {
  sandbox: 'https://sandbox-api-pay.line.me',
  production: 'https://api-pay.line.me'
};

// 生成 LINE Pay 簽章
function generateSignature(channelSecret, uri, body, nonce) {
  const message = channelSecret + uri + JSON.stringify(body) + nonce;
  return crypto.createHmac('sha256', channelSecret)
    .update(message)
    .digest('base64');
}

// ========== API 路由 ==========

// 取得所有商品
app.get('/api/products', (req, res) => {
  const { category } = req.query;
  let query = 'SELECT * FROM products WHERE available = 1';
  const params = [];

  if (category && category !== 'all') {
    query += ' AND category = ?';
    params.push(category);
  }

  query += ' ORDER BY category, id';

  db.all(query, params, (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
    } else {
      res.json(rows);
    }
  });
});

// 取得單一商品
app.get('/api/products/:id', (req, res) => {
  db.get('SELECT * FROM products WHERE id = ?', [req.params.id], (err, row) => {
    if (err) {
      res.status(500).json({ error: err.message });
    } else if (!row) {
      res.status(404).json({ error: '商品不存在' });
    } else {
      res.json(row);
    }
  });
});

// 新增商品
app.post('/api/products', upload.single('image'), (req, res) => {
  const { name, description, price, category } = req.body;
  const image = req.file ? `/uploads/${req.file.filename}` : null;

  db.run(
    'INSERT INTO products (name, description, price, category, image) VALUES (?, ?, ?, ?, ?)',
    [name, description, price, category, image],
    function(err) {
      if (err) {
        res.status(500).json({ error: err.message });
      } else {
        res.json({
          id: this.lastID,
          name,
          description,
          price,
          category,
          image
        });
      }
    }
  );
});

// 更新商品
app.put('/api/products/:id', upload.single('image'), (req, res) => {
  const { name, description, price, category, available } = req.body;
  let image = req.body.existingImage;
  
  if (req.file) {
    image = `/uploads/${req.file.filename}`;
  }

  db.run(
    'UPDATE products SET name = ?, description = ?, price = ?, category = ?, image = ?, available = ? WHERE id = ?',
    [name, description, price, category, image, available || 1, req.params.id],
    function(err) {
      if (err) {
        res.status(500).json({ error: err.message });
      } else {
        res.json({ message: '商品更新成功' });
      }
    }
  );
});

// 刪除商品
app.delete('/api/products/:id', (req, res) => {
  db.run('DELETE FROM products WHERE id = ?', [req.params.id], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
    } else {
      res.json({ message: '商品刪除成功' });
    }
  });
});

// 創建訂單
app.post('/api/orders', (req, res) => {
  const { customerName, customerPhone, customerAddress, items, notes } = req.body;
  
  // 計算總金額
  let totalAmount = 0;
  const productIds = items.map(item => item.id);
  
  db.all(
    `SELECT * FROM products WHERE id IN (${productIds.map(() => '?').join(',')})`,
    productIds,
    (err, products) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const productMap = {};
      products.forEach(p => {
        productMap[p.id] = p;
      });

      items.forEach(item => {
        const product = productMap[item.id];
        if (product) {
          totalAmount += product.price * item.quantity;
        }
      });

      // 創建訂單
      db.run(
        'INSERT INTO orders (customer_name, customer_phone, customer_address, total_amount, notes) VALUES (?, ?, ?, ?, ?)',
        [customerName, customerPhone, customerAddress, totalAmount, notes],
        function(err) {
          if (err) {
            return res.status(500).json({ error: err.message });
          }

          const orderId = this.lastID;

          // 新增訂單項目
          const stmt = db.prepare('INSERT INTO order_items (order_id, product_id, product_name, quantity, price) VALUES (?, ?, ?, ?, ?)');
          
          items.forEach(item => {
            const product = productMap[item.id];
            if (product) {
              stmt.run(orderId, item.id, product.name, item.quantity, product.price);
            }
          });

          stmt.finalize();

          res.json({
            orderId,
            totalAmount,
            message: '訂單建立成功'
          });
        }
      );
    }
  );
});

// 取得訂單
app.get('/api/orders/:id', (req, res) => {
  db.get('SELECT * FROM orders WHERE id = ?', [req.params.id], (err, order) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!order) {
      return res.status(404).json({ error: '訂單不存在' });
    }

    db.all('SELECT * FROM order_items WHERE order_id = ?', [req.params.id], (err, items) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json({ ...order, items });
    });
  });
});

// 取得所有訂單
app.get('/api/orders', (req, res) => {
  db.all('SELECT * FROM orders ORDER BY created_at DESC', [], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
    } else {
      res.json(rows);
    }
  });
});

// 更新訂單狀態
app.put('/api/orders/:id/status', (req, res) => {
  const { status } = req.body;
  db.run(
    'UPDATE orders SET status = ? WHERE id = ?',
    [status, req.params.id],
    function(err) {
      if (err) {
        res.status(500).json({ error: err.message });
      } else {
        res.json({ message: '訂單狀態更新成功' });
      }
    }
  );
});

// LINE Pay 請求支付
app.post('/api/linepay/request', async (req, res) => {
  try {
    const { orderId, amount, productName } = req.body;
    
    const nonce = Date.now().toString();
    const orderId_str = `ORDER_${orderId}_${nonce}`;
    
    const requestBody = {
      amount: Math.round(amount),
      currency: 'TWD',
      orderId: orderId_str,
      packages: [{
        id: 'package_1',
        amount: Math.round(amount),
        products: [{
          name: productName || '餐點訂單',
          quantity: 1,
          price: Math.round(amount)
        }]
      }],
      redirectUrls: {
        confirmUrl: `http://localhost:${PORT}/payment/confirm?orderId=${orderId}`,
        cancelUrl: `http://localhost:${PORT}/payment/cancel?orderId=${orderId}`
      }
    };

    const uri = '/v3/payments/request';
    const signature = generateSignature(
      LINE_PAY_CONFIG.channelSecret,
      uri,
      requestBody,
      nonce
    );

    const response = await axios.post(
      `${LINE_PAY_API[LINE_PAY_CONFIG.env]}${uri}`,
      requestBody,
      {
        headers: {
          'Content-Type': 'application/json',
          'X-LINE-ChannelId': LINE_PAY_CONFIG.channelId,
          'X-LINE-Authorization-Nonce': nonce,
          'X-LINE-Authorization': signature
        }
      }
    );

    if (response.data.returnCode === '0000') {
      // 更新訂單的交易ID
      db.run(
        'UPDATE orders SET transaction_id = ?, line_pay_transaction_id = ? WHERE id = ?',
        [orderId_str, response.data.info.transactionId, orderId]
      );

      res.json({
        success: true,
        paymentUrl: response.data.info.paymentUrl.web,
        transactionId: response.data.info.transactionId
      });
    } else {
      res.status(400).json({
        success: false,
        message: response.data.returnMessage
      });
    }
  } catch (error) {
    console.error('LINE Pay 請求錯誤:', (error.response && error.response.data) || error.message);
    res.status(500).json({
      success: false,
      message: '支付請求失敗',
      error: (error.response && error.response.data) || error.message
    });
  }
});

// LINE Pay 確認支付
app.post('/api/linepay/confirm', async (req, res) => {
  try {
    const { transactionId, orderId } = req.body;
    
    // 取得訂單資訊
    db.get('SELECT * FROM orders WHERE id = ?', [orderId], async (err, order) => {
      if (err || !order) {
        return res.status(404).json({ success: false, message: '訂單不存在' });
      }

      const nonce = Date.now().toString();
      const requestBody = {
        amount: Math.round(order.total_amount),
        currency: 'TWD'
      };

      const uri = `/v3/payments/${transactionId}/confirm`;
      const signature = generateSignature(
        LINE_PAY_CONFIG.channelSecret,
        uri,
        requestBody,
        nonce
      );

      try {
        const response = await axios.post(
          `${LINE_PAY_API[LINE_PAY_CONFIG.env]}${uri}`,
          requestBody,
          {
            headers: {
              'Content-Type': 'application/json',
              'X-LINE-ChannelId': LINE_PAY_CONFIG.channelId,
              'X-LINE-Authorization-Nonce': nonce,
              'X-LINE-Authorization': signature
            }
          }
        );

        if (response.data.returnCode === '0000') {
          // 更新訂單付款狀態
          db.run(
            'UPDATE orders SET payment_status = ?, status = ? WHERE id = ?',
            ['paid', 'confirmed', orderId]
          );

          res.json({
            success: true,
            message: '付款成功'
          });
        } else {
          res.status(400).json({
            success: false,
            message: response.data.returnMessage
          });
        }
      } catch (error) {
        console.error('LINE Pay 確認錯誤:', (error.response && error.response.data) || error.message);
        res.status(500).json({
          success: false,
          message: '付款確認失敗',
          error: (error.response && error.response.data) || error.message
        });
      }
    });
  } catch (error) {
    console.error('確認支付錯誤:', error);
    res.status(500).json({
      success: false,
      message: '付款確認失敗'
    });
  }
});

// 支付確認頁面
app.get('/payment/confirm', (req, res) => {
  const { orderId, transactionId } = req.query;
  res.redirect(`/confirm.html?orderId=${orderId}&transactionId=${transactionId}`);
});

// 支付取消頁面
app.get('/payment/cancel', (req, res) => {
  const { orderId } = req.query;
  res.redirect(`/cancel.html?orderId=${orderId}`);
});

// 創建上傳資料夾
const fs = require('fs');
if (!fs.existsSync('uploads')) {
  fs.mkdirSync('uploads');
}

// 啟動伺服器
app.listen(PORT, () => {
  console.log(`伺服器運行於 http://localhost:${PORT}`);
});