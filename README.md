# The Resistance: Avalon (Real-time)

    avalon/
    ├─ package.json
    ├─ server.js        กติกาและ Socket.io
    └─ public/          index.html, style.css, app.js

## ติดตั้งและรัน (ต้องมี Node.js 18 ขึ้นไป)
    cd avalon
    npm install
    npm start
เปิด http://localhost:3000

## ให้เพื่อนเข้าผ่าน Wi-Fi เดียวกัน
1. เครื่องที่รันและมือถือทุกเครื่องต้องอยู่ Wi-Fi วงเดียวกัน
2. ดู IP จากบรรทัด "ในวง Wi-Fi" ใน terminal (หรือใช้ `ipconfig` บน Windows, `ipconfig getifaddr en0` บน Mac, `hostname -I` บน Linux)
3. เปิดจอควบคุมและมือถือที่ http://<IP>:3000 เช่น http://192.168.1.20:3000
4. ถ้าเข้าไม่ได้: อนุญาต Node.js ใน Firewall (Private network) และตรวจว่า Wi-Fi ไม่ได้เปิด AP/Client Isolation (พบบ่อยใน Wi-Fi สาธารณะ)

## หมายเหตุ
- ราชาถูกสุ่มใหม่ทุกครั้ง (ไม่ซ้ำคนเดิมติดกัน) ตามโจทย์ กติกาต้นฉบับจะเวียนตามเข็มนาฬิกา
- รีเฟรชแท็บเดิมแล้วกลับเข้าเกมได้ แต่ปิดแท็บจะกลับเข้าไม่ได้
- ห้องเก็บในหน่วยความจำ ปิดเซิร์ฟเวอร์แล้วหายหมด
