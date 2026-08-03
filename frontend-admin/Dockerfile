# 使用跨平台基础镜像 (支持 ARM 和 X86)
FROM --platform=$BUILDPLATFORM nginx:1.25-alpine AS builder

# 设置工作目录
WORKDIR /app

# 复制源代码
COPY src/ /app/

# 最终运行镜像
FROM nginx:1.25-alpine

# 添加标签信息
LABEL maintainer="developer@example.com"
LABEL description="excel办公用品统计分析系统"
LABEL version="1.0.0"

# 创建非root用户运行nginx
RUN addgroup -g 1001 -S appgroup && \
    adduser -u 1001 -S appuser -G appgroup

# 复制nginx配置文件
COPY nginx.conf /etc/nginx/nginx.conf

# 从builder阶段复制静态文件
COPY --from=builder /app /usr/share/nginx/html

# 复制VBA代码到可下载目录
COPY vba/ /usr/share/nginx/html/vba/

# 设置文件权限
RUN chown -R appuser:appgroup /usr/share/nginx/html && \
    chown -R appuser:appgroup /var/cache/nginx && \
    chown -R appuser:appgroup /var/log/nginx && \
    touch /var/run/nginx.pid && \
    chown -R appuser:appgroup /var/run/nginx.pid

# 暴露端口
EXPOSE 8082

# 健康检查
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:8082/ || exit 1

# 以非root用户运行
USER appuser

# 启动nginx
CMD ["nginx", "-g", "daemon off;"]
