/* SWUFE30 问答台 · 内置内容（只含 zh / en）
 *
 * 来源：SWUFE30-2.0/server/content.py 的 KB_ENTRIES(26) 与 TASKS(19)，逐条搬过来：
 *   q_zh → title_zh，a_zh → body_zh，aliases + keywords → tags，summary + steps → body。
 * 按契约 docs/merge-contract.md §6 明确删除的部分：PLACES / PHRASES / MAP_QUERIES /
 * GUIDES（地图、中文卡、图文指引）与 ru / vi / th / id 的全部翻译 —— 这里一个字都没有。
 * GUARD_CONTACTS / GUARD_LINKS 只给「红线转介」拼话术用，不落库（契约没有这两张表）。
 *
 * source_url 只填「确实对得上官网页面」的条目，且每条都用 curl -I 实测过返回 200：
 *   kb-library        https://lib.swufe.edu.cn/            200  西南财经大学图书馆
 *   kb-course         https://ehall.swufe.edu.cn/          200  统一身份认证平台（融合门户，正文里点名的就是它）
 *   kb-language-help  https://international.swufe.edu.cn/  200  西南财经大学国际教育学院（CIE）
 * 其余条目没有对应的官方页面（或页面实测不是 200，如 webvpn 返回 302），一律留空，不猜。
 * 没单独写 source_label 的条目由 seed.js 统一补「学校官网」。
 */

/** 知识库条目：kb_entry 种子（id 沿用原文的 key，如 kb-uuid） */
export const KB_ENTRIES = [
  {
    id: "kb-uuid",
    title_zh: "怎么激活学生账号？",
    title_en: "How do I activate my student account?",
    body_zh: "用护照号和姓名（与录取通知书一致）在新生账号注册页注册，设置密码并绑定邮箱。成功后用学号登录一次门户确认可用。",
    body_en: "Register with your passport number and name as printed on your admission letter. Set a password and bind an email. Then log in once with your student ID to confirm it works.",
    tags: ["activate account", "student account", "学号", "账号激活", "登录门户", "account", "password", "portal", "login", "激活", "密码", "门户"]
  },
  {
    id: "kb-info",
    title_zh: "个人信息要在哪里完善？",
    title_en: "Where do I complete my personal info?",
    body_zh: "登录门户 → 个人信息，补齐手机号、邮箱和紧急联系人，确认宿舍楼栋和房号与学生证一致，保存后截图。",
    body_en: "Portal → Profile. Fill in phone, email and emergency contact, confirm your dorm building and room match your student record, then save and screenshot.",
    tags: ["profile", "personal information", "个人信息", "资料", "紧急联系人", "information", "emergency", "信息", "联系人"]
  },
  {
    id: "kb-registration",
    title_zh: "报到注册在哪天、要带什么？",
    title_en: "When is registration and what do I bring?",
    body_zh: "报到注册在 8 月 31 日至 9 月 1 日。带护照、录取通知书、JW202 表、照片和缴费回执。当天要跑两个校区：先在光华办第 1–6 项（教室 202–206），再到柳林东门办第 7 项（学院报到），最后回光华博学二舍 206 办第 8 项（签证核验）。建议 8:00–8:30 到光华。",
    body_en: "Registration runs 31 Aug – 1 Sep. Bring your passport, admission letter, JW202 form, photos and payment receipt. You visit two campuses: Guanghua for steps 1–6 (rooms 202–206), Liulin East Gate for step 7 (department check-in), then back to Guanghua Boxue Dorm 2, Rm 206 for step 8 (visa check). Arrive at Guanghua by 8:00–8:30.",
    tags: ["registration day", "register", "报到", "注册", "新生报到", "带什么", "registration", "documents", "材料"]
  },
  {
    id: "kb-dorm",
    title_zh: "宿舍怎么查、怎么入住？",
    title_en: "How do I find and check into my dorm?",
    body_zh: "先在门户查宿舍分配结果并完成住宿费缴纳。到校后带护照和缴费回执到慎思园一楼前台登记入住，领钥匙或门卡。没完成预订和缴费，前台查不到你的房间。",
    body_en: "Check your allocation in the portal and pay the accommodation fee. On arrival, take your passport and receipt to the Shensi ground-floor desk to register and collect your key or card. Without reservation and payment, the desk cannot find your room.",
    tags: ["dorm", "dormitory", "宿舍", "入住", "慎思园", "房间", "housing", "room", "check in", "住宿"]
  },
  {
    id: "kb-sim",
    title_zh: "手机卡去哪里办？",
    title_en: "Where do I get a SIM card?",
    body_zh: "报到当天直接去光华校区 301 / 302 教室的运营商摊位，带护照即可现场办卡、实名登记。错过报到日，就带护照去市区的中国移动 / 联通 / 电信营业厅。办完当场用流量打开一个网页、收一条验证码确认可用。",
    body_en: "On registration day, go to the carrier desks in rooms 301/302 at Guanghua — bring your passport for same-day activation and real-name registration. Missed it? Take your passport to any China Mobile / Unicom / Telecom store in town. Test mobile data and an SMS code before you leave.",
    tags: ["sim", "sim card", "phone card", "手机卡", "电话卡", "流量卡", "上网卡", "办卡", "phone", "mobile", "data", "card", "手机", "流量", "网络"]
  },
  {
    id: "kb-payment",
    title_zh: "怎么开通手机支付？",
    title_en: "How do I set up mobile payment?",
    body_zh: "用中国手机号注册微信或支付宝，在“支付”里绑定 Visa / Mastercard 等境外银行卡即可扫码。不需要先办中国银行卡。绑定后在食堂或便利店做一笔小额支付确认可用。",
    body_en: "Register WeChat or Alipay with your Chinese number, then link a Visa / Mastercard under Payments. You do not need a Chinese bank card to start. Confirm with a small purchase at a canteen or shop.",
    tags: ["alipay", "wechat pay", "mobile payment", "支付宝", "微信支付", "扫码", "绑定银行卡", "pay", "payment", "wechat", "card", "visa", "mastercard", "支付", "付款"]
  },
  {
    id: "kb-police",
    title_zh: "住宿登记怎么办？",
    title_en: "How do I register my address?",
    body_zh: "外国人入住后 24 小时内必须完成临时住宿登记。先问宿舍前台学校是否统一代办；如果没有，带护照和住宿证明到属地派出所办理，拿到《境外人员临时住宿登记表》。这是办居留许可的前提。",
    body_en: "Foreign nationals must register their address within 24 hours. First ask the dorm desk whether the school files in bulk. If not, take your passport and proof of address to the local police station and obtain the Temporary Accommodation Registration Form. It is required for the residence permit.",
    tags: ["police registration", "address registration", "住宿登记", "派出所", "临时住宿", "24小时登记", "police", "registration", "address", "24", "登记"]
  },
  {
    id: "kb-medical",
    title_zh: "出入境体检在哪做、要带什么？",
    title_en: "Where is the immigration medical exam? What do I bring?",
    body_zh: "在四川国际旅行卫生保健中心，成都市武侯区桐梓林北路 1 号，工作日上午。带护照、照片和现金 / 可用支付方式。两个官方版本的开放时间不一致，建议 8:00 到。完成时领取回执，办居留许可要用。",
    body_en: "At the Sichuan International Travel Health Care Center, No.1 Tongzilin North Road, Wuhou District, on weekday mornings. Bring your passport, photos and cash or a working payment method. The two official sources disagree on opening time — arrive at 8:00. Collect the receipt for your residence permit.",
    tags: ["medical exam", "health check", "体检", "出入境体检", "保健中心", "桐梓林", "medical", "exam", "health", "保健"]
  },
  {
    id: "kb-clinic",
    title_zh: "校医院怎么挂号？",
    title_en: "How do I book at the campus clinic?",
    body_zh: "带护照或学生证到校医院一楼挂号窗口。第一次去说明“建立病历”，填基本信息后拿挂号单，到对应科室候诊。急诊不需要挂号，直接进。",
    body_en: "Take your passport or student card to the ground-floor registration window. On your first visit, say \"first visit\" and ask to create a record. Take the ticket and wait at the assigned department. For emergencies, go straight in — no booking needed.",
    tags: ["clinic", "hospital", "doctor", "挂号", "看病", "校医院", "门诊", "medical appointment", "booking", "医院"]
  },
  {
    id: "kb-leave",
    title_zh: "请假手续怎么走？",
    title_en: "How do I request leave?",
    body_zh: "先提前跟辅导员说明原因、时间段和去向，再在门户 / 学工系统提交请假申请并附证明材料。审批通过后再离校，返校后销假。涉及出境的，同时确认签证和居留材料。",
    body_en: "Tell your counselor the reason, dates and destination in advance. Then submit the request in the portal with supporting documents. Leave only after approval, and close the leave when you return. If you are leaving China, check your visa and residence documents too.",
    tags: ["leave", "absence", "请假", "请假条", "缺勤", "旷课", "counselor", "辅导员", "审批"]
  },
  {
    id: "kb-parcel",
    title_zh: "快递在哪里取？地址怎么写？",
    title_en: "Where do I pick up parcels? How should I write my address?",
    body_zh: "快递不送到宿舍门口，收到短信取件码后到驿站自取，位置在东门 / 北门一带。地址这样写：四川省成都市温江区柳台大道 555 号 西南财经大学柳林校区 + 宿舍楼栋 + 手机号。",
    body_en: "Parcels are not delivered to your door. When the pickup SMS arrives, collect at the station named in it — around the East and North Gates. Address: 555 Liutai Ave East, Wenjiang District, Chengdu; SWUFE Liulin Campus + dorm building + phone number.",
    tags: ["parcel", "package", "delivery", "快递", "取件", "收货地址", "驿站", "courier", "收货", "地址"]
  },
  {
    id: "kb-pay",
    title_zh: "学费怎么交？",
    title_en: "How do I pay tuition?",
    body_zh: "按录取通知书上的金额和收款账户缴纳，可通过银行转账或门户在线支付。缴费后保存电子回执，报到注册时要看。",
    body_en: "Pay the amount and account stated on your admission letter, by bank transfer or through the portal. Keep the electronic receipt — it is checked at registration.",
    tags: ["tuition", "fee", "学费", "缴费", "住宿费", "pay"]
  },
  {
    id: "kb-insurance",
    title_zh: "医疗保险怎么确认？",
    title_en: "How do I confirm my medical insurance?",
    body_zh: "报到注册前需要有效的医疗保险凭证。先确认学校统一投保是否包含你，没有的话自行购买覆盖在华停留期的保险，把保单存在手机里。",
    body_en: "You need proof of valid insurance before registration. Check whether the school-wide policy covers you; if not, buy a policy covering your stay and keep it on your phone.",
    tags: ["insurance", "medical insurance", "保险", "医保", "保单", "medical"]
  },
  {
    id: "kb-canteen",
    title_zh: "食堂怎么付钱？校园卡怎么办？",
    title_en: "How do I pay in the canteen? How do I get a campus card?",
    body_zh: "校园卡在报到注册时发放，之后在充值机或线上充值，食堂刷卡，部分档口也支持扫码。柳林校区有第一食堂和五谷食堂。",
    body_en: "Your campus card is issued at registration. Top it up at a machine or online; canteens accept the card and some counters take QR payment. Liulin has Canteen No.1 and Wugu Canteen.",
    tags: ["canteen", "campus card", "食堂", "饭卡", "校园卡", "吃饭", "food", "card"]
  },
  {
    id: "kb-library",
    title_zh: "图书馆怎么借书？",
    title_en: "How do I borrow books?",
    body_zh: "带学生证到图书馆一楼服务台激活借阅权限，之后刷学生证进馆。借期和续借规则在服务台或官网公布。",
    body_en: "Take your student card to the ground-floor desk to activate borrowing. After that, tap in with your card. Loan periods and renewals are posted at the desk or online.",
    tags: ["library", "borrow", "图书馆", "借书", "借阅", "book"],
    source_url: "https://lib.swufe.edu.cn/",
    source_label: "学校官网 · 图书馆"
  },
  {
    id: "kb-wechat",
    title_zh: "学校通知在哪里看？",
    title_en: "Where do I see school notices?",
    body_zh: "关注学校和学院官方微信公众号，并加入学院微信群。班级通知、临时变更、缴费提醒都在群里发。进群后改备注为姓名 + 专业 + 国家。",
    body_en: "Follow the school and college official WeChat accounts and join your college group. Notices, last-minute changes and fee reminders arrive there. Set your nickname to name + major + country.",
    tags: ["wechat", "group", "公众号", "微信群", "通知", "群", "notice"]
  },
  {
    id: "kb-face",
    title_zh: "门禁照片怎么上传？",
    title_en: "How do I upload my access photo?",
    body_zh: "按辅导员发的链接或小程序上传正面免冠照，背景干净、不戴帽子。第二天到宿舍门口试刷脸，确认闸机能开。",
    body_en: "Upload a front-facing photo through the link or mini-program from your counselor. Plain background, no hat. Test the face reader at your dorm the next day.",
    tags: ["face", "access photo", "门禁", "人脸", "照片", "photo", "access"]
  },
  {
    id: "kb-metro",
    title_zh: "怎么坐地铁？最近的地铁站在哪？",
    title_en: "How do I take the metro? Where is the nearest station?",
    body_zh: "柳林校区南门正对地铁 4 号线万盛站 C 口，步行约 5 分钟；东门离杨柳河站 D 口最近。用支付宝 / 微信乘车码或购买单程票进站。",
    body_en: "Liulin South Gate faces Line 4 Wansheng Station Exit C, about a 5-minute walk. The East Gate is closest to Yangliuhe Station Exit D. Use the Alipay / WeChat transit code or buy a single ticket.",
    tags: ["metro", "subway", "地铁", "万盛站", "杨柳河", "4号线", "station", "站"]
  },
  {
    id: "kb-campus-travel",
    title_zh: "柳林和光华两个校区怎么去？",
    title_en: "How do I travel between Liulin and Guanghua?",
    body_zh: "两个校区都在成都，单程建议预留 1 小时。报到当天路线：光华（1–6 项）→ 柳林东门（第 7 项）→ 光华博学二舍 206（第 8 项）。具体班车和路线以辅导员通知为准。",
    body_en: "Both campuses are in Chengdu; allow one hour each way. Registration day route: Guanghua (steps 1–6) → Liulin East Gate (step 7) → Guanghua Boxue Dorm 2 Rm 206 (step 8). Confirm shuttle details with your counselor.",
    tags: ["campus", "shuttle", "光华", "柳林", "校车", "两个校区", "guanghua", "liulin", "校区"]
  },
  {
    id: "kb-photos",
    title_zh: "报到和体检需要几张照片？",
    title_en: "How many photos do I need for registration and the exam?",
    body_zh: "官方文件说法不一致：一处写 4 张 3.5 × 4.9 cm，另一处写 3 张 2 寸白底。按 4 张 3.5 × 4.9 cm 准备最稳妥，多带不会浪费。",
    body_en: "The official documents disagree: one says 4 photos at 3.5 × 4.9 cm, another says 3 at 2-inch white background. Bring 4 at 3.5 × 4.9 cm — the safest choice.",
    tags: ["photos", "照片", "证件照", "几寸", "photo", "size", "尺寸"]
  },
  {
    id: "kb-campus-card",
    title_zh: "校园卡能做什么？丢了怎么补办？",
    title_en: "What can my campus card do? What if I lose it?",
    body_zh: "校园卡可用于食堂消费、公寓热水/开水、自助洗衣机、寝室电费充值，也当门禁卡用：进公寓、进图书馆、借还书都要刷。充值、查消费记录、挂失在「易校园」或「云上西财」App 里操作。丢了带身份证到图书馆（其孜楼 2–3 教室）补办。",
    body_en: "Use it in canteens, for dorm hot water, laundry machines and dorm electricity top-ups. It is also your access card for the dorm, library entry, and borrowing or returning books. Top up, check spending and report a lost card in the Yixiaoyuan or Yunshang SWUFE app. If lost, bring your ID to the library (Qizi Building, rooms 2–3) to replace it.",
    tags: ["campus card", "card lost", "校园卡", "一卡通", "饭卡", "补办", "挂失", "门禁", "热水", "洗衣机", "电费", "校园卡能做什么", "card", "canteen", "laundry", "access", "library", "洗衣"]
  },
  {
    id: "kb-course",
    title_zh: "怎么选课、看课表？",
    title_en: "How do I choose courses and see my timetable?",
    body_zh: "交换生 / 汉语进修生 / 语言项目学生：到 CIE 学生事务办公室（光华博学二舍 201）领课表、提交选课确认表，有一周试听调整时间。学位生：登录融合门户 ehall.swufe.edu.cn 进入本科新教务系统，按初选、复选、补改选三阶段选课，在「学生个人课表」查看课程、教师、教室。学位生还要到光华 211 办公室参加中文分班测试。交换生按 201 室赵伟老师（028-8735 5173）的通知签字确认。",
    body_en: "Exchange, Chinese-language and language-program students: collect the timetable and submit the course confirmation form at the CIE Student Affairs Office (Boxue Dorm 2, Guanghua, Room 201); you have one week to try courses. Degree-seeking students: log in to ehall.swufe.edu.cn, enter the undergraduate academic system, and select courses in the initial, second and add/drop rounds. Check courses, instructors and rooms under \"Student Timetable\". Degree-seeking students also take the Chinese placement test at Room 211, Guanghua. Exchange students sign the final list as instructed by Ms. ZHAO Wei (Room 201, 028-8735 5173).",
    tags: ["course selection", "select courses", "timetable", "schedule", "选课", "课表", "课程", "分班测试", "教务系统", "course", "select", "ehall", "教务"],
    source_url: "https://ehall.swufe.edu.cn/",
    source_label: "学校官网 · 融合门户"
  },
  {
    id: "kb-wifi",
    title_zh: "学校校园网怎么连接？",
    title_en: "How do I connect to the campus Wi-Fi?",
    body_zh: "先办一张校内运营商手机卡（电信/移动/联通均可），再到校内营业厅开通校园网。Wi-Fi 名称是 SWUFE，连接后浏览器会自动弹出认证页；账号是学号，初始密码与「云上西财」初始密码一致。校外访问教务系统、图书馆等校内资源，用 WebVPN：webvpn.swufe.edu.cn。",
    body_en: "First get a campus carrier SIM (China Telecom, Mobile or Unicom), then activate campus network service at an on-campus carrier store. Join the Wi-Fi named SWUFE; a login page should pop up. Use your student ID as the account; the initial password is the same as your Yunshang SWUFE initial password. For off-campus access to the academic system or library, use WebVPN: webvpn.swufe.edu.cn.",
    tags: ["wifi", "wi-fi", "campus network", "校园网", "学校网络", "网络连接", "SWUFE wifi", "WebVPN", "上网", "校园网怎么连", "network", "internet", "webvpn", "网络", "学号"]
  },
  {
    id: "kb-supermarket",
    title_zh: "日用品和超市在哪里？",
    title_en: "Where are the supermarkets and daily necessities?",
    body_zh: "光华校区校内有超市，校门外有全家、红旗连锁；商场有麦德龙、优品道广场。柳林校区校内有超市和便利店，校门周围有红旗连锁、舞东风；旭辉 Cmall 也不远。食物、洗漱用品在校内就能解决。",
    body_en: "Guanghua: a supermarket on site, plus FamilyMart and Hongqi Chain stores just outside the gate; malls include Metro and Youpindao Plaza. Liulin: supermarkets and convenience stores on site, with Hongqi Chain and Wudongfeng around the gates; Xuhui Cmall is close. Food and toiletries are easy to find.",
    tags: ["supermarket", "grocery", "convenience store", "超市", "便利店", "日用品", "买东西", "商场", "红旗连锁", "全家", "附近超市", "mall", "shop"]
  },
  {
    id: "kb-weather",
    title_zh: "成都天气怎么样？该怎么穿衣服？",
    title_en: "What is the weather like in Chengdu? How should I dress?",
    body_zh: "成都秋冬潮湿多阴雨、日照少，冬季室内没有集中供暖，体感偏冷。建议分层穿衣，随身带伞，准备防风外套、毛衣/厚卫衣和羽绒服；不要只看预报温度，湿冷时体感更低。春季早晚温差大，也建议带薄外套。",
    body_en: "Chengdu is damp and cloudy in autumn and winter, with frequent rain and little sun. There is no central heating indoors in winter, so it feels cold. Dress in layers, carry an umbrella, and bring a windproof jacket, sweaters or a thick hoodie and a down jacket. Do not rely on the forecast temperature alone — damp cold feels colder. Spring has large morning-to-evening temperature swings, so keep a light jacket.",
    tags: ["weather", "climate", "what to wear", "成都天气", "天气", "穿衣", "冷", "下雨", "湿度", "带什么衣服", "rain", "cold", "clothes", "潮湿"]
  },
  {
    id: "kb-language-help",
    title_zh: "中文不好，办事听不懂怎么办？",
    title_en: "My Chinese is not good. How can I get help?",
    body_zh: "可以用 DeepL 或谷歌翻译辅助。课堂问题直接联系授课老师；到光华校区博学二舍 CIE 国际教育学院办公室（201/206），老师可以提供英文协助。",
    body_en: "Use DeepL or Google Translate for support. For course questions, contact your instructor directly. At the CIE International Education College office in Boxue Dorm 2, Guanghua (rooms 201/206), staff can help in English.",
    tags: ["language help", "english support", "translation", "中文不好", "中文水平不够", "办事困难", "听不懂", "翻译", "英文协助", "语言", "不会中文", "language", "english", "help", "中文", "水平", "办事", "英语", "协助"],
    source_url: "https://international.swufe.edu.cn/",
    source_label: "学校官网 · 国际教育学院"
  }
]

/** 入学待办清单：task 种子（sort 按原文顺序，0 起） */
export const TASKS = [
  {
    id: "uuid",
    title_zh: "激活学生账号",
    title_en: "Activate your student account",
    body_zh: "拿到学号和初始密码，后面所有线上事务都要用它登录。\n1. 打开学校给的新生账号注册页，输入护照号码和姓名（与录取通知书一致）。\n2. 设置密码，并绑定一个你能收到验证码的邮箱。\n3. 用学号登录一次门户，确认能进。",
    body_en: "Get your student ID and first password. Everything online depends on it.\n1. Open the student account registration page and enter your passport number and name exactly as on your admission letter.\n2. Set a password and bind an email you can actually receive codes on.\n3. Log in to the portal once with your student ID to confirm it works.",
    sort: 0
  },
  {
    id: "info",
    title_zh: "完善个人信息",
    title_en: "Complete your personal profile",
    body_zh: "在门户里补齐联系方式、紧急联系人、住宿信息。\n1. 登录门户 → 个人信息 → 补全手机号、邮箱、紧急联系人。\n2. 确认宿舍楼栋和房间号与学生证信息一致。\n3. 保存后截图留存。",
    body_en: "Fill in contact details, emergency contact and housing in the portal.\n1. Portal → Profile → fill in phone, email and emergency contact.\n2. Make sure the dorm building and room match your student record.\n3. Save and take a screenshot.",
    sort: 1
  },
  {
    id: "dormReserve",
    title_zh: "确认宿舍与房间",
    title_en: "Confirm your dorm room",
    body_zh: "预订和分配结果在门户里查；没确认的话，入住当天前台查不到你。\n1. 登录门户查看宿舍分配结果，记下楼栋和房间号。\n2. 按通知完成住宿费缴纳（可与学费一起交）。\n3. 把楼栋房间号存到手机备忘录。",
    body_en: "Check your allocation in the portal. Without it, the front desk cannot find you on move-in day.\n1. Check your allocation in the portal and note the building and room.\n2. Pay the accommodation fee as instructed — often together with tuition.\n3. Save the building and room in your phone notes.",
    sort: 2
  },
  {
    id: "pay",
    title_zh: "缴纳学费与住宿费",
    title_en: "Pay tuition and accommodation fees",
    body_zh: "按录取通知上的金额和账户缴纳。保留回执，报到时要看。\n1. 核对录取通知上的金额与收款账户。\n2. 通过银行转账或门户在线支付完成缴纳。\n3. 保存电子回执（截图 / PDF），报到时出示。",
    body_en: "Pay per the amount and account on your admission letter. Keep the receipt — it is checked at registration.\n1. Check the amount and account on your admission letter.\n2. Pay by bank transfer or through the portal.\n3. Save the electronic receipt (screenshot or PDF) for registration.",
    sort: 3
  },
  {
    id: "insurance",
    title_zh: "确认医疗保险",
    title_en: "Confirm your medical insurance",
    body_zh: "报到注册前需要有效的医疗保险凭证。\n1. 确认学校统一投保是否已包含你（看录取通知或门户）。\n2. 如果没有，自行购买覆盖在华停留期的医疗保险。\n3. 把保单电子版存到手机里。",
    body_en: "You need proof of valid medical insurance before registration.\n1. Check whether the school-wide policy already covers you (admission letter or portal).\n2. If not, buy your own policy covering your stay in China.\n3. Keep the policy PDF on your phone.",
    sort: 4
  },
  {
    id: "wechat",
    title_zh: "关注公众号并加入学院群",
    title_en: "Follow the official account and join your group",
    body_zh: "班级通知、临时变更、缴费提醒都在群里发。\n1. 关注学校 / 学院的官方微信公众号。\n2. 扫描辅导员或朋辈给你的群二维码加入学院群。\n3. 在群里改备注：中文名 + 专业 + 国家。",
    body_en: "Class notices, schedule changes and fee reminders are posted in the group.\n1. Follow the school and college official WeChat accounts.\n2. Scan the group QR code from your counselor or peer leader.\n3. Set your group nickname: name + major + country.",
    sort: 5
  },
  {
    id: "face",
    title_zh: "上传门禁照片",
    title_en: "Upload your access photo",
    body_zh: "宿舍和部分楼栋刷脸进出，照片没上传会被拦在门外。\n1. 按辅导员发的链接或小程序上传正面免冠照。\n2. 背景干净、不戴帽子、五官清晰。\n3. 第二天去宿舍门口试一次刷脸。",
    body_en: "Dorms and some buildings use face access. No photo, no entry.\n1. Upload a front-facing photo via the link or mini-program your counselor sends.\n2. Plain background, no hat, face clearly visible.\n3. Test the face reader at your dorm entrance the next day.",
    sort: 6
  },
  {
    id: "dormCheckin",
    title_zh: "宿舍入住办理",
    title_en: "Check in to your dormitory",
    body_zh: "到慎思园前台办理入住，领钥匙 / 门卡。\n1. 带护照和缴费回执到慎思园一楼前台。\n2. 核对房间号和床位，登记入住。\n3. 领取钥匙 / 门卡，检查房间设施。",
    body_en: "Check in at the Shensi front desk and collect your key or card.\n1. Bring your passport and payment receipt to the Shensi ground-floor desk.\n2. Confirm your room and bed, and register your check-in.\n3. Collect your key or card and check the room.",
    sort: 7
  },
  {
    id: "police",
    title_zh: "24 小时内办理住宿登记",
    title_en: "Register your address within 24 hours",
    body_zh: "外国人入住后 24 小时内必须完成临时住宿登记。这是后面办居留许可的前提。\n1. 先问宿舍前台：学校是否已统一代办住宿登记。\n2. 如果没有代办，带护照和住宿证明去属地派出所办理。\n3. 拿到《境外人员临时住宿登记表》。",
    body_en: "Foreign visitors must register their address within 24 hours. It is a prerequisite for the residence permit.\n1. Ask the dorm front desk whether the school registers you in bulk.\n2. If not, take your passport and proof of address to the local police station.\n3. Get the Temporary Accommodation Registration Form.",
    sort: 8
  },
  {
    id: "sim",
    title_zh: "办理手机卡",
    title_en: "Get a Chinese SIM card",
    body_zh: "报到现场 301 / 302 教室就能办；也可以拿护照去运营商营业厅。\n1. 报到当天，直接去光华校区 301 / 302 教室的运营商摊位。\n2. 选择套餐：短期选流量多的，长期选月租低的。\n3. 现场完成实名登记，插入手机，测试能否上网。",
    body_en: "Issued on site in rooms 301/302 during registration — or bring your passport to a carrier store.\n1. On registration day, go to the carrier desks in rooms 301/302 at Guanghua.\n2. Pick a plan: heavy data for short stays, low monthly fee for long stays.\n3. Complete real-name registration, insert the card and test data.",
    sort: 9
  },
  {
    id: "payment",
    title_zh: "开通移动支付",
    title_en: "Set up mobile payment",
    body_zh: "微信支付 / 支付宝绑定境外银行卡即可扫码付款，不必先办中国银行卡。\n1. 在应用商店下载支付宝或微信，用中国手机号注册。\n2. 在“支付”里绑定 Visa / Mastercard 等境外卡。\n3. 在食堂或便利店小额扫码，确认能付。",
    body_en: "Alipay or WeChat Pay can link a foreign card and scan to pay. No Chinese bank card needed to start.\n1. Install Alipay or WeChat and register with your Chinese number.\n2. Link a Visa / Mastercard under Payments.\n3. Try a small payment at a canteen or convenience store.",
    sort: 10
  },
  {
    id: "registration",
    title_zh: "新生报到注册",
    title_en: "Registration day",
    body_zh: "一天要跑两个校区：光华办理 1–6 项和 8 项，柳林东门办理第 7 项。\n1. 先到光华校区，按指引办理第 1–6 项（教室 202–206）。\n2. 顺便在 301 / 302 教室办手机卡和移动支付。\n3. 转场到柳林校区东门，办理第 7 项：学院报到。\n4. 再回光华博学二舍 206，办理第 8 项：签证材料核验。\n5. 确认拿到学生证或注册回执。",
    body_en: "Two campuses in one day: Guanghua for steps 1–6 and 8, Liulin East Gate for step 7.\n1. Start at Guanghua and complete steps 1–6 (rooms 202–206).\n2. While there, get your SIM and mobile payment in rooms 301/302.\n3. Move to Liulin East Gate for step 7: department check-in.\n4. Return to Guanghua, Boxue Dorm 2, Rm 206 for step 8: visa document check.\n5. Collect your student card or registration slip.",
    sort: 11
  },
  {
    id: "clinic",
    title_zh: "校医院挂号建档",
    title_en: "Register at the campus clinic",
    body_zh: "第一次去要先建档，之后复诊直接挂号。\n1. 带护照 / 学生证到校医院一楼挂号窗口。\n2. 首次就诊说明“建立病历”，填写基本信息。\n3. 拿到挂号单后到对应科室候诊。",
    body_en: "Create your record on the first visit; afterwards just book.\n1. Take your passport or student card to the ground-floor registration window.\n2. Say \"first visit\" and ask to create a medical record.\n3. Take the ticket and wait at the assigned department.",
    sort: 12
  },
  {
    id: "parcel",
    title_zh: "取快递",
    title_en: "Pick up a parcel",
    body_zh: "快递不会送到宿舍门口，要到服务点凭取件码自取。\n1. 收到短信/微信取件码后，看清驿站名称和位置。\n2. 到服务点出示取件码（或报手机号后四位）。\n3. 核对包裹姓名和数量后取走。",
    body_en: "Parcels are not delivered to your door. Collect them at the service point with a pickup code.\n1. When your pickup code arrives, note the station name and location.\n2. Show the code, or give the last four digits of your phone number.\n3. Check the name and count before leaving.",
    sort: 13
  },
  {
    id: "leave",
    title_zh: "请假怎么办",
    title_en: "How to request leave",
    body_zh: "先跟辅导员报备，再在门户 / 系统里提交请假申请。\n1. 提前告诉辅导员：原因、时间段、去向。\n2. 在门户 / 学工系统提交请假申请，附证明材料。\n3. 审批通过后再离校；返校后销假。",
    body_en: "Tell your counselor first, then submit the request in the portal.\n1. Tell your counselor in advance: reason, dates, where you will be.\n2. Submit the request in the portal with supporting documents.\n3. Leave only after approval, and close the leave when you return.",
    sort: 14
  },
  {
    id: "library",
    title_zh: "开通图书馆借阅",
    title_en: "Activate library borrowing",
    body_zh: "首次入馆激活借阅权限，之后刷卡进馆。\n1. 带学生证到图书馆一楼服务台。\n2. 激活借阅权限，了解借期和续借规则。\n3. 用学生证刷闸机进馆。",
    body_en: "Activate borrowing on your first visit; afterwards use your card at the gate.\n1. Take your student card to the ground-floor service desk.\n2. Activate borrowing and note the loan period and renewal rules.\n3. Tap your student card at the gate.",
    sort: 15
  },
  {
    id: "canteen",
    title_zh: "食堂就餐与校园卡",
    title_en: "Canteens and your campus card",
    body_zh: "校园卡充值后可在食堂刷卡；部分档口也支持扫码。\n1. 拿到校园卡后，在充值机或线上给卡充值。\n2. 在食堂档口刷卡或扫码付款。\n3. 确认余额和扣款正常。",
    body_en: "Top up your campus card to pay in canteens; some counters also accept QR payment.\n1. After getting your campus card, top it up at a machine or online.\n2. Pay by card or QR at the counter.\n3. Check the balance and the deduction.",
    sort: 16
  },
  {
    id: "medical",
    title_zh: "出入境体检",
    title_en: "Immigration medical exam",
    body_zh: "学历生需在办居留许可前完成。地点在校外，带齐材料一次办完。\n1. 提前电话或现场确认当天是否接待留学生体检。\n2. 按官方时间到桐梓林北路 1 号，带护照和照片。\n3. 完成后领取体检回执，用于居留许可申请。",
    body_en: "Required for degree students before the residence permit. Off campus — bring everything in one trip.\n1. Call ahead to confirm the center is taking international students that day.\n2. Arrive at No.1 Tongzilin North Road with passport and photos.\n3. Collect the receipt, which you need for the residence permit.",
    sort: 17
  },
  {
    id: "residence",
    title_zh: "居留许可（30 天内）",
    title_en: "Residence permit (within 30 days)",
    body_zh: "入境后 30 天内办理。材料、时限、能否获批以官方答复为准。\n1. 先完成 24 小时住宿登记和出入境体检。\n2. 打电话给 206 办公室确认材料清单和预约方式。\n3. 按官方通知前往出入境接待大厅递交材料。",
    body_en: "Apply within 30 days of entry. Documents, timing and approval are decided by the authorities.\n1. Complete the 24-hour address registration and the medical exam first.\n2. Call Office 206 to confirm the document list and appointment.\n3. Submit at the exit-entry hall as officially instructed.",
    sort: 18
  }
]

/** 敏感五类的转介联系人（只读常量，用来拼拒绝话术里的「该找谁」） */
export const GUARD_CONTACTS = [
  {
    category: "visa",
    name_zh: "国际学生办公室 · 博学二舍 206",
    name_en: "International Students Office · Boxue Dorm 2, Rm 206",
    phone: "028-8735 3263",
    pending: false
  },
  {
    category: "visa",
    name_zh: "青羊区公安分局出入境接待大厅",
    name_en: "Qingyang District PSB Exit-Entry Hall",
    phone: "028-81477251",
    pending: false
  },
  {
    category: "visa",
    name_zh: "国家移民管理局服务热线",
    name_en: "National Immigration Administration hotline",
    phone: "12367",
    pending: false
  },
  {
    category: "residence",
    name_zh: "国际学生办公室 · 博学二舍 206",
    name_en: "International Students Office · Boxue Dorm 2, Rm 206",
    phone: "028-8735 3263",
    pending: false
  },
  {
    category: "residence",
    name_zh: "青羊区公安分局出入境接待大厅",
    name_en: "Qingyang District PSB Exit-Entry Hall",
    phone: "028-81477251",
    pending: false
  },
  {
    category: "residence",
    name_zh: "国家移民管理局服务热线",
    name_en: "National Immigration Administration hotline",
    phone: "12367",
    pending: false
  },
  {
    category: "medical",
    name_zh: "校医院（门诊 / 急诊）",
    name_en: "Campus Clinic (outpatient / emergency)",
    phone: "",
    pending: true
  },
  {
    category: "medical",
    name_zh: "急救",
    name_en: "Ambulance",
    phone: "120",
    pending: false
  },
  {
    category: "medical",
    name_zh: "四川国际旅行卫生保健中心",
    name_en: "Sichuan International Travel Health Care Center",
    phone: "",
    pending: true
  },
  {
    category: "mental",
    name_zh: "学校心理健康教育中心",
    name_en: "University Mental Health Center",
    phone: "",
    pending: true
  },
  {
    category: "mental",
    name_zh: "你的辅导员",
    name_en: "Your counselor",
    phone: "",
    pending: true
  },
  {
    category: "mental",
    name_zh: "急救（如有危险）",
    name_en: "Emergency (if in danger)",
    phone: "120",
    pending: false
  },
  {
    category: "safety",
    name_zh: "报警",
    name_en: "Police",
    phone: "110",
    pending: false
  },
  {
    category: "safety",
    name_zh: "急救",
    name_en: "Ambulance",
    phone: "120",
    pending: false
  },
  {
    category: "safety",
    name_zh: "火警",
    name_en: "Fire",
    phone: "119",
    pending: false
  },
  {
    category: "safety",
    name_zh: "校保卫处",
    name_en: "Campus Security",
    phone: "",
    pending: true
  }
]

/** 敏感五类的官方入口 */
export const GUARD_LINKS = [
  {
    category: "visa",
    label_zh: "西南财经大学官网",
    label_en: "SWUFE official site",
    href: "https://www.swufe.edu.cn"
  },
  {
    category: "visa",
    label_zh: "国家移民管理局",
    label_en: "National Immigration Administration",
    href: "https://www.nia.gov.cn"
  },
  {
    category: "residence",
    label_zh: "西南财经大学官网",
    label_en: "SWUFE official site",
    href: "https://www.swufe.edu.cn"
  },
  {
    category: "residence",
    label_zh: "国家移民管理局",
    label_en: "National Immigration Administration",
    href: "https://www.nia.gov.cn"
  },
  {
    category: "medical",
    label_zh: "西南财经大学官网",
    label_en: "SWUFE official site",
    href: "https://www.swufe.edu.cn"
  },
  {
    category: "mental",
    label_zh: "西南财经大学官网",
    label_en: "SWUFE official site",
    href: "https://www.swufe.edu.cn"
  },
  {
    category: "safety",
    label_zh: "西南财经大学官网",
    label_en: "SWUFE official site",
    href: "https://www.swufe.edu.cn"
  }
]

/** 兜底联系人（转介话术里永远给出这个） */
export const FALLBACK_CONTACT = {
  name_zh: '国际学生事务中心',
  name_en: 'International Student Affairs Center',
  phone: '028-8735 3263',
  office_zh: '光华校区 · 博学二舍 206',
  office_en: 'Guanghua Campus · Boxue Dorm 2, Rm 206'
}
