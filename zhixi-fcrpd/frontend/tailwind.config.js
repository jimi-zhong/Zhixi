/** @type {import('tailwindcss').Config} */
module.exports = {
    // 核心修复：告诉Tailwind去扫描哪些文件
    content: [
      "./index.html",                  // 扫描项目根目录的 index.html
      "./src/**/*.{js,ts,jsx,tsx}",    // 扫描 src/ 目录下所有子文件夹中的 .js, .ts, .jsx, .tsx 文件
    ],
    
    // 您原有的 theme 配置（如果有的话可以放在这里）
    theme: {
      extend: {},
    },
    
    // 您已经正确配置了 plugins 部分
    plugins: [
      require('@tailwindcss/typography'),
    ],
  }