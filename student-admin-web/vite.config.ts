import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import UnoCSS from 'unocss/vite'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { NaiveUiResolver } from 'unplugin-vue-components/resolvers'
import { resolve } from 'path'

export default defineConfig({
  // 使用绝对路径：本项目 router 采用 createWebHistory，
  // 子路由刷新时资源仍从站点根目录加载，静态托管（EdgeOne Pages）更稳定。
  base: '/',
  plugins: [
    vue(),
    UnoCSS(),
    AutoImport({
      imports: ['vue', 'vue-router', 'pinia'],
      dts: 'src/types/auto-imports.d.ts',
    }),
    Components({
      resolvers: [NaiveUiResolver()],
      dts: 'src/types/components.d.ts',
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // 构建产物按职责分目录，避免 80 个文件平铺在 assets/ 根目录。
        // Vite 自动维护 chunk 间相对引用，无需手动搬移（手动搬移会断链且被下次 build 推翻）。
        chunkFileNames: (chunk) => {
          const n = chunk.name || ''
          // 图标：@vicons 命名以 Outline/Sharp 结尾；Add/ChevronRight 为无后缀图标名
          if (/Outline$|Sharp$|^Add$|^ChevronRight$/.test(n)) return 'assets/icons/[name]-[hash].js'
          // 视图：页面级组件（Manage=GroupManage、Inspection=ClassInspection、Flag=RedFlag 等）
          // P1 新增：Exam(ExamList) / FiveEdu / TermComment 命中 views 组，避免落到 assets/ 根目录
          // P3 新增：Homework(MyHomework) / Intent / Combos / AssignScore / Timetable 也归入 views 组
          if (/(List|Page|Center|Chat|Workbench|DataScreen|Analysis|Advice|Comment|Layout|Config|Manage|Inspection|Flag|GradeWork|Rules|Records|Exam|FiveEdu|TermComment|Homework|Timetable)$/.test(n)
              || /^(AI|Ai|Login|Profile|System|Schedule|Learning|Score|Student|Teacher|Class|Course|File|Message|Notice|OperLog|Intent|Combos|AssignScore)/.test(n)) {
            return 'assets/views/[name]-[hash].js'
          }
          // Naive UI 组件：新增 Statistic/Divider/DatePicker/Tabs/Switch
          // P3 新增：Radio / Checkbox（选科意愿页）也归入 components 组
          if (/^(DataTable|FormItem|Grid|Input|Select|Tag|Dropdown|Popconfirm|Popover|Space|Tooltip|RadioGroup|InputNumber|Avatar|Icon|Empty|Spin|Suffix|NextFrame|Statistic|Divider|DatePicker|Tabs|Switch|Radio|Checkbox|Alert|DrawerContent|Upload)/.test(n)
              || /^(next-frame|get-slot)/.test(n)) {
            return 'assets/components/[name]-[hash].js'
          }
          if (/^(use-|utils|composables|format-|get$|create$|happens-|ai$|upload$|moral$|exam$|k12$|_plugin|homework$|selection$)/.test(n)) {
            return 'assets/shared/[name]-[hash].js'
          }
          return 'assets/[name]-[hash].js'
        },
        assetFileNames: (asset) => {
          const n = asset.name || ''
          if (n.endsWith('.css')) return 'assets/css/[name]-[hash][extname]'
          return 'assets/media/[name]-[hash][extname]'
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
