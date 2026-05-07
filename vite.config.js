import { defineConfig } from 'vite'

export default defineConfig({
  base: './', // 确保图片路径不出错
  build: {
    rollupOptions: {
      input: {
        main: 'pages/demos/water-demo.html' // 明确告诉 Vite：这才是入口！
      }
    }
  }
})