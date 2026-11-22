import { createApp } from 'vue'
import { createPinia } from 'pinia'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'
import App from './App.vue'
import router from './router'
// tailwind-compat 是官方为组件库场景提供的 reset（unocss#2127）：
// 与 tailwind.css 的唯一实质差异是不再把 button 背景压成 transparent——
// 原 tailwind.css 的 [type="button"] 规则与 Naive UI 的 .n-button 特异性平手且层叠靠后，
// 会导致所有按钮默认背景失效（亮色下不易察觉，暗色模式露馅）。
import 'uno.css'
import '@unocss/reset/tailwind-compat.css'

const app = createApp(App)
const pinia = createPinia()
pinia.use(piniaPluginPersistedstate)

app.use(pinia)
app.use(router)
app.mount('#app')
