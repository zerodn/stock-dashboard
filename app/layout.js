export const metadata = {
  title: 'Stock Dashboard - Chi tiết cổ phiếu',
  description: 'Phân tích dòng tiền và cung cầu cổ phiếu',
}

export default function RootLayout({ children }) {
 return (
    <html lang="vi">
      <body style={{ margin: 0, background: '#fff' }}>{children}</body>
    </html>
  )
}
