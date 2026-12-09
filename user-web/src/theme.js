// Chế độ giao diện: 'system' | 'light' | 'dark' (lưu localStorage). Script trong index.html làm việc tương tự lúc tải trang.
export const getTheme = () => localStorage.getItem('oris-theme') || 'system'

export function setTheme(mode) {
  if (mode === 'system') localStorage.removeItem('oris-theme')
  else localStorage.setItem('oris-theme', mode)
  const dark = mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}
