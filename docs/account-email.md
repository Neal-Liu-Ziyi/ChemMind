# Account email verification, onboarding and Ops SMTP guide

ChemMind requires email ownership verification before public self-service registration creates a new account. Administrators can also create isolated research accounts directly from **Your account → Manage accounts → Create account** (setting an initial temporary password that the user must change on first sign-in), so local and internal deployments work without SMTP.

## User flows

- **Self-service register:** login page → Create account → Send verification email → open link → set password → sign in. Registration links expire after 30 minutes.
- **Administrator-created account (no SMTP needed):** sign in as administrator → Your account → Manage accounts → Create account → share the temporary password with the researcher → researcher signs in and chooses their own password.
- **Bind or replace email:** Your account → Profile → Email binding → enter destination email and current password → confirm the emailed link.
- **Forgot password:** login page → Forgot password → enter a verified email → follow the link → set a new password. Reset links expire after 15 minutes.
- **Existing users:** login and research data are preserved. Historical contact emails remain unverified until confirmed.

One normalized, verified email can belong to one account, enforced by a database unique index even under concurrent requests. Case and surrounding spaces are normalized; provider-specific aliases such as `+lab` and dots are not merged.

---

## 运维配置指南：阿里云邮件推送（生产部署推荐）

以下流程可直接交由运维同事配置。支持**服务器 `.env` 文件配置**或**管理员网页后台可视化配置**两种方式。

### 第一步：阿里云邮件推送控制台准备

1. 登录 **阿里云控制台 → 邮件推送（DirectMail）**。
2. **发信域名**：新建专用于发信的二级域名（例如 `mail.yourdomain.com`），按阿里云提示在 DNS 中添加所有权验证 TXT、**SPF**、**DKIM** 与 MX/CNAME 解析，等待域名状态变为“验证通过”。
3. **发信地址**：在“发信地址”中新建账号（例如 `noreply@mail.yourdomain.com`），发信类型选择“触发邮件”，并点击右侧 **“设置 SMTP 密码”**（注意：此处设置的是独立的发信 SMTP 密码，不是阿里云登录密码或 AccessKey）。
4. **SMTP 服务器地域地址与端口**：
   - 华东 1（杭州，默认主地域）：`smtpdm.aliyun.com`，端口 **`465`**（SSL 加密）
   - 新加坡：`smtpdm-ap-southeast-1.aliyun.com`，端口 **`465`**
   - 华南 1 / 悉尼等其他地域请以控制台显示的 SMTP 服务地址为准，统一使用 **`465`** SSL 端口（阿里云 ECS 默认封禁 25 端口，80 端口不支持 STARTTLS，请固定使用 `465`）。

### 第二步：在 ChemMind 中写入配置（二选一）

#### 方式 A：通过管理员网页后台配置并实测（无需重启服务）
1. 使用管理员账号登录 ChemMind，点击右上角齿轮 **Settings（设置） → 平台邮件推送（SMTP · 管理员专属）**。
2. 点击 **“填入阿里云邮件推送预设”**，填写：
   - **平台访问地址**：公网 HTTPS 域名（如 `https://chem.yourdomain.com`，末尾不带斜杠）
   - **SMTP 发信账号**：如 `noreply@mail.yourdomain.com`
   - **SMTP 密码**：第一步在阿里云控制台设置的 SMTP 密码
   - **发件人显示（From）**：如 `ChemMind <noreply@mail.yourdomain.com>`
     > **关键校验规则**：阿里云邮件推送强制要求 `From` 尖括号 `<...>` 内的邮箱地址与 `SMTP 发信账号` **完全一致**，否则会报 `553 Mail from must equal authorized user`。
3. 在“测试收件邮箱”填入真实邮箱，点击 **“发送测试邮件”** 确认收件正常，然后点击 **“保存邮件配置”** 即刻生效。

#### 方式 B：通过服务器 `.env` 配置文件写入
在项目根目录私有的 `.env` 文件（权限 `0600`，切勿提交至 Git）中配置：

```dotenv
CHEMMIND_PUBLIC_URL=https://chem.yourdomain.com
CHEMMIND_SMTP_HOST=smtpdm.aliyun.com
CHEMMIND_SMTP_PORT=465
CHEMMIND_SMTP_USER=noreply@mail.yourdomain.com
CHEMMIND_SMTP_PASSWORD=阿里云发信地址的SMTP密码
CHEMMIND_MAIL_FROM=ChemMind <noreply@mail.yourdomain.com>
```

修改 `.env` 文件后执行 `./start.sh`（或 `systemctl --user restart auto-r.service`）重新加载。

---

## 本地开发测试配置（Gmail 应用专用密码）

本地开发在未部署公网域名和阿里云之前，可直接使用个人 Gmail 零成本测试完整注册与找回密码链路：

1. 确保 Google 账号已开启 **两步验证（2-Step Verification）**，前往 Google 账号安全设置 → **应用专用密码（App passwords）** 生成一个 16 位专用密码。
2. 登录本地管理员账号（`http://localhost:4173/v2/`）→ **Settings → 平台邮件推送（SMTP）** → 点击 **“填入 Gmail 测试预设”**（或在 `.env` 中填入）：

```dotenv
CHEMMIND_PUBLIC_URL=http://localhost:4173
CHEMMIND_SMTP_HOST=smtp.gmail.com
CHEMMIND_SMTP_PORT=587
CHEMMIND_SMTP_USER=你的账号@gmail.com
CHEMMIND_SMTP_PASSWORD=16位Google应用专用密码（去掉空格）
CHEMMIND_MAIL_FROM=ChemMind <你的账号@gmail.com>
```

3. 点击 **“发送测试邮件”** 验证通过后点击 **“保存邮件配置”**，即可在登录页测试 **Create account** 真实收信注册（`http://localhost:4173` 生成的验证链接仅在运行 ChemMind 的本机浏览器中有效）。

---

## Reverse-proxy rate limiting and implementation notes

- **Nginx reverse proxy (`deploy/public/auto-r.nginx.conf.template`):** Both Nginx (`auto_r_login` and `auto_r_mail` `limit_req_zone` buckets) and the Node authentication gateway enforce per-client-IP rate limits across `/api/auth/login`, `/api/auth/register`, `/api/auth/forgot-password`, `/api/auth/verify-email` and `/api/auth/reset-password`. When requests arrive from the trusted loopback proxy (`127.0.0.1` / `::1`), `auth-service.mjs` reads the validated `X-Real-IP` header supplied by Nginx so individual external IPs are throttled independently; direct non-loopback connections ignore `X-Real-IP` headers to prevent spoofing.
- **Token security:** Migration `188_account_email.sql` stores only SHA-256 token digests in `public.account_email_tokens`. Raw links are delivered exclusively by email, placed in URL `#` fragments (out of HTTP access logs), and cleared from the browser address bar immediately on load.

Validation commands:

```sh
node --test apps/api/test/auth-service.test.mjs apps/api/test/account-mailer.test.mjs apps/api/test/email-delivery-settings.test.mjs tests/public-deployment.test.mjs
RUN_CHAT_DATABASE_TESTS=1 RUN_ACCOUNT_BROWSER_TESTS=1 node --test tests/account-email-integration.test.mjs
npm run build:web
```
