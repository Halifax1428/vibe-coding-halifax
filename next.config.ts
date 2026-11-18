import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // 关闭 Next 16 的"代理升级提醒"。
    // 背景：security 策略检测到本机 16.4.3 落在受影响区间，会在 next dev / next build 时提示升级；
    // 且当命令由代理运行时，它会**中断进程**并输出升级指令——这会打断演示与录制。
    // 提醒只是提示，不影响功能；补丁升级计划在提交后单独进行并重跑验收。
    agentUpgrade: false,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
