require("dotenv").config(); 

const express = require("express");
const cors = require("cors");
const mysql = require("mysql2");

const app = express();
app.use(cors());
app.use(express.json());

// Conexión a MySQL
const db = mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME
});


db.connect(err => {
  if (err) {
    console.error("Error conectando a MySQL:", err);
  } else {
    console.log("Conectado a MySQL correctamente");
  }
});

// Ruta de prueba
app.get("/", (req, res) => {
  res.send("API de Inventario funcionando correctamente 🚀");
});

// Obtener productos
app.get("/productos", (req, res) => {
  db.query("SELECT * FROM productos", (err, results) => {
    if (err) {
      res.status(500).send(err);
    } else {
      res.json(results);
    }
  });
});

// Crear producto
app.post("/productos", (req, res) => {
  const { nombre, categoria, precio, stock, stock_minimo } = req.body;

  const sql = `
    INSERT INTO productos (nombre, categoria, precio, stock, stock_minimo)
    VALUES (?, ?, ?, ?, ?)
  `;

  db.query(sql, [nombre, categoria, precio, stock, stock_minimo], (err, result) => {
    if (err) {
      res.status(500).send(err);
    } else {
      res.json({ message: "Producto creado correctamente", id: result.insertId });
    }
  });
});

app.post("/movimientos", (req, res) => {
  const { producto_id, tipo, cantidad } = req.body;

  // 1️⃣ Obtener stock actual
  db.query(
    "SELECT stock FROM productos WHERE id = ?",
    [producto_id],
    (err, results) => {
      if (err) return res.status(500).json(err);

      if (results.length === 0) {
        return res.status(404).json({ message: "Producto no encontrado" });
      }

      let stockActual = results[0].stock;
      let nuevoStock = stockActual;

      if (tipo === "ENTRADA") {
        nuevoStock += cantidad;
      } else if (tipo === "SALIDA") {
        if (cantidad > stockActual) {
          return res.status(400).json({ message: "Stock insuficiente" });
        }
        nuevoStock -= cantidad;
      }

      // 2️⃣ Actualizar stock en productos
      db.query(
        "UPDATE productos SET stock = ? WHERE id = ?",
        [nuevoStock, producto_id],
        (err) => {
          if (err) return res.status(500).json(err);

          // Actualizar stock
          db.query(
            "INSERT INTO movimientos (producto_id, tipo, cantidad, fecha) VALUES (?, ?, ?, NOW())",
            [producto_id, tipo, cantidad],
            (err, result) => {
              if (err) return res.status(500).json(err);

              res.json({
                message: "Movimiento registrado correctamente",
                nuevoStock,
              });
            }
          );
        }
      );
    }
  );
});

// Obtener todos los movimientos
app.get("/movimientos", (req, res) => {
  const sql = `
    SELECT m.id, m.producto_id, p.nombre AS producto_nombre,
           m.tipo, m.cantidad, m.fecha
    FROM movimientos m
    JOIN productos p ON m.producto_id = p.id
    ORDER BY m.fecha DESC
  `;

  db.query(sql, (err, results) => {
    if (err) return res.status(500).json(err);
    res.json(results);
  });
});


// Obtener productos con bajo stock
app.get("/alertas", (req, res) => {
  const sql = `
    SELECT * FROM productos
    WHERE stock <= stock_minimo
  `;

  db.query(sql, (err, results) => {
    if (err) {
      res.status(500).send(err);
    } else {
      res.json(results);
    }
  });
});

// Resumen para dashboard
app.get("/dashboard", (req, res) => {

  const totalProductosQuery = "SELECT COUNT(*) AS total FROM productos";
  const bajoStockQuery = "SELECT COUNT(*) AS total FROM productos WHERE stock <= stock_minimo";
  const entradasHoyQuery = `
    SELECT COUNT(*) AS total 
    FROM movimientos 
    WHERE tipo = 'ENTRADA' 
    AND DATE(fecha) = CURDATE()
  `;
  const salidasHoyQuery = `
    SELECT COUNT(*) AS total 
    FROM movimientos 
    WHERE tipo = 'SALIDA' 
    AND DATE(fecha) = CURDATE()
  `;

// Actualizar producto
app.put("/productos/:id", (req, res) => {
  const { id } = req.params;
  const { nombre, categoria, precio, stock, stock_minimo, estado } = req.body;

  const sql = `
    UPDATE productos 
    SET nombre = ?, categoria = ?, precio = ?, stock = ?, stock_minimo = ?, estado = ?
    WHERE id = ?
  `;

  db.query(
    sql,
    [nombre, categoria, precio, stock, stock_minimo, estado, id],
    (err, result) => {
      if (err) {
        return res.status(500).json(err);
      }

      if (result.affectedRows === 0) {
        return res.status(404).json({ message: "Producto no encontrado" });
      }

      res.json({ message: "Producto actualizado correctamente" });
    }
  );
});


// Eliminar producto (validando movimientos)
app.delete("/productos/:id", (req, res) => {
  const { id } = req.params;

  // 1️⃣ Verificar si tiene movimientos asociados
  const checkSql = "SELECT COUNT(*) AS total FROM movimientos WHERE producto_id = ?";

  db.query(checkSql, [id], (err, results) => {
    if (err) {
      console.error("Error verificando movimientos:", err);
      return res.status(500).json({ error: "Error interno del servidor" });
    }

    const totalMovimientos = results[0].total;

    if (totalMovimientos > 0) {
      return res.status(400).json({
        message: "No se puede eliminar el producto porque tiene movimientos registrados",
      });
    }

    // 2️⃣ Si no tiene movimientos, eliminar
    const deleteSql = "DELETE FROM productos WHERE id = ?";

    db.query(deleteSql, [id], (err, result) => {
      if (err) {
        console.error("Error eliminando producto:", err);
        return res.status(500).json({ error: "Error interno del servidor" });
      }

      if (result.affectedRows === 0) {
        return res.status(404).json({ message: "Producto no encontrado" });
      }

      res.json({ message: "Producto eliminado correctamente" });
    });
  });
});

app.post("/login", (req, res) => {
  const { email, password } = req.body;

  db.query(
    "SELECT * FROM usuarios WHERE email = ?",
    [email],
    (err, results) => {
      if (err) return res.status(500).json(err);

      if (results.length === 0) {
        return res.status(401).json({ message: "Usuario no encontrado" });
      }

      const user = results[0];

      if (user.password !== password) {
        return res.status(401).json({ message: "Contraseña incorrecta" });
      }

      if (user.estado === 0) {
        return res.status(403).json({ message: "Usuario inactivo" });
      }

      res.json({
        id: user.id,
        name: user.nombre,
        email: user.email,
        role: user.rol,
      });
    }
  );
});




  db.query(totalProductosQuery, (err1, totalProductos) => {
    if (err1) return res.status(500).send(err1);

    db.query(bajoStockQuery, (err2, bajoStock) => {
      if (err2) return res.status(500).send(err2);

      db.query(entradasHoyQuery, (err3, entradasHoy) => {
        if (err3) return res.status(500).send(err3);

        db.query(salidasHoyQuery, (err4, salidasHoy) => {
          if (err4) return res.status(500).send(err4);

          res.json({
            totalProductos: totalProductos[0].total,
            bajoStock: bajoStock[0].total,
            entradasHoy: entradasHoy[0].total,
            salidasHoy: salidasHoy[0].total,
          });
        });
      });
    });
  });
});


const PORT = process.env.PORT || 3000;


app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});
