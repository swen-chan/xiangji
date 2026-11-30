// 乡建DAO官网（https://xjdao.xyz/api/nodes）真实 30 个官方节点地理数据与每节点 10 家示范商户生成器
// 所有经纬度均为标准 WGS-84（与 Esri World_Topo_Map 实时瓦片零偏移对齐）

export const OFFICIAL_NODES = [
  // ===== 北京（9 个官方节点 → 全国视角聚合为「北京 · 9 节点」） =====
  {
    id: "3mtluovmo2or5",
    name: "北京共仁公益基金会",
    shortName: "共仁公益基金会",
    clusterId: "cluster-beijing",
    clusterName: "北京",
    province: "北京市",
    city: "北京",
    lat: 39.968,
    lng: 116.314,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulvokj5r5",
    description: "与农民共建生态家园，守护绿水青山，整合社会资源推动乡村可持续发展。",
    regionKey: "beijing",
  },
  {
    id: "3mtluovop4wr5",
    name: "国仁乡建",
    shortName: "国仁乡建",
    clusterId: "cluster-beijing",
    clusterName: "北京",
    province: "北京市",
    city: "北京",
    lat: 39.992,
    lng: 116.332,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulvpj7rr5",
    description: "二十余年深耕生态农业CSA、爱故乡计划与全国乡建试验区。",
    regionKey: "beijing",
  },
  {
    id: "3mtluovvvsjr5",
    name: "北京小毛驴市民农园",
    shortName: "小毛驴市民农园",
    clusterId: "cluster-beijing",
    clusterName: "北京",
    province: "北京市",
    city: "北京",
    lat: 40.095,
    lng: 116.162,
    safeBox: { latMin: 40.068, latMax: 40.128, lngMin: 116.136, lngMax: 116.215 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulvwm3br5",
    description: "位于海淀苏家坨凤凰岭脚下，国内社区支持农业（CSA）标志性市民农园。",
    regionKey: "beijing",
  },
  {
    id: "3mtluowmgekr5",
    name: "农家女x和平妇女",
    shortName: "农家女x和平妇女",
    clusterId: "cluster-beijing",
    clusterName: "北京",
    province: "北京市",
    city: "北京",
    lat: 40.172,
    lng: 116.435,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulwmdtgr5",
    description: "深耕中国农村妇女赋能发展三十余年，培育遍布全国的金种子女性带头人。",
    regionKey: "beijing",
  },
  {
    id: "3mtluow46o2r5",
    name: "国仁乡建传媒小组",
    shortName: "国仁传媒小组",
    clusterId: "cluster-beijing",
    clusterName: "北京",
    province: "北京市",
    city: "北京",
    lat: 39.998,
    lng: 116.475,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulw5dh4r5",
    description: "联结乡村实践者与全球南方学者，通过影像、直播与专栏传播乡土知识。",
    regionKey: "beijing",
  },
  {
    id: "3mtluowbpz6r5",
    name: "公平田野",
    shortName: "公平田野",
    clusterId: "cluster-beijing",
    clusterName: "北京",
    province: "北京市",
    city: "北京",
    lat: 40.162,
    lng: 116.652,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulwcbcor5",
    description: "社会化生态农业联盟发起方，连接全国生态农场与城市食农社区。",
    regionKey: "beijing",
  },
  {
    id: "3mtluowlepkr5",
    name: "北京下营村千亩梯田",
    shortName: "下营村千亩梯田",
    clusterId: "cluster-beijing",
    clusterName: "北京",
    province: "北京市",
    city: "北京",
    lat: 40.305,
    lng: 117.168,
    safeBox: { latMin: 40.286, latMax: 40.322, lngMin: 117.142, lngMax: 117.194 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulwlbver5",
    description: "位于平谷镇罗营下营村，村级领办合作社打造千亩梯田与共享田园。",
    regionKey: "beijing",
  },
  {
    id: "3mtluowfxtrr5",
    name: "北京初心农道",
    shortName: "北京初心农道",
    clusterId: "cluster-beijing",
    clusterName: "北京",
    province: "北京市",
    city: "北京",
    lat: 39.856,
    lng: 116.322,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulwgamxr5",
    description: "致力于县域乡村振兴整村运营、乡村治理与生态农产品数字化流通。",
    regionKey: "beijing",
  },
  {
    id: "3mtluow6nw5r5",
    name: "丹心向阳新媒体",
    shortName: "丹心向阳新媒体",
    clusterId: "cluster-beijing",
    clusterName: "北京",
    province: "北京市",
    city: "北京",
    lat: 39.912,
    lng: 116.658,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulw7b7fr5",
    description: "以短视频与深度内容助力乡土品牌出圈，激发青年关注乡村建设。",
    regionKey: "beijing",
  },

  // ===== 福建（7 个官方节点 → 全国视角聚合为「福建 · 7 节点」） =====
  {
    id: "3mtluovps6gr5",
    name: "屏南乡村振兴研究院",
    shortName: "屏南乡村振兴院",
    clusterId: "cluster-fujian",
    clusterName: "福建",
    province: "福建省",
    city: "宁德屏南",
    lat: 26.912,
    lng: 118.986,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulvqj4cr5",
    description: "扎根屏南古村落文创活化与整村振兴实践的校地合作研究院。",
    regionKey: "fujian",
  },
  {
    id: "3mtluovxuqyr5",
    name: "屏南爱故乡生态农业专业合作社",
    shortName: "屏南爱故乡合作社",
    clusterId: "cluster-fujian",
    clusterName: "福建",
    province: "福建省",
    city: "宁德屏南",
    lat: 26.858,
    lng: 119.048,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulvy4vfr5",
    description: "扎根屏南熙岭乡四坪村，运营小毛驴四坪农园、爱故乡驿站与生态特产。",
    regionKey: "fujian",
  },
  {
    id: "3mtluovyupgr5",
    name: "福州滋农网络科技有限公司",
    shortName: "福州滋农游学",
    clusterId: "cluster-fujian",
    clusterName: "福建",
    province: "福建省",
    city: "福州",
    lat: 26.076,
    lng: 119.276,
    safeBox: { latMin: 26.042, latMax: 26.122, lngMin: 119.165, lngMax: 119.318 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulw27dvr5",
    description: "融合乡村自然游学、培田/霞浦乡宿与小泥巴生态农场的城乡链接平台。",
    regionKey: "fujian",
  },
  {
    id: "3mtluow3a4rr5",
    name: "福建农林大学“大国三农”读书会",
    shortName: "农林大国三农读书会",
    clusterId: "cluster-fujian",
    clusterName: "福建",
    province: "福建省",
    city: "福州",
    lat: 26.086,
    lng: 119.224,
    safeBox: { latMin: 26.046, latMax: 26.128, lngMin: 119.148, lngMax: 119.288 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulw4cdur5",
    description: "连续六年深耕高校三农田野调研与乡村社会实践的青年共学节点。",
    regionKey: "fujian",
  },
  {
    id: "3mtluowi6bvr5",
    name: "仙游县干得好研究院",
    shortName: "仙游干得好合作社",
    clusterId: "cluster-fujian",
    clusterName: "福建",
    province: "福建省",
    city: "莆田仙游",
    lat: 25.362,
    lng: 118.692,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulwidc3r5",
    description: "深入一线生产钟山生态大米、紫米、古法菜籽油与林下羊肚菌。",
    regionKey: "fujian",
  },
  {
    id: "3mtluowj5emr5",
    name: "永春生态文明研究院",
    shortName: "永春生态文明院",
    clusterId: "cluster-fujian",
    clusterName: "福建",
    province: "福建省",
    city: "泉州永春",
    lat: 25.324,
    lng: 118.294,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulwjbtrr5",
    description: "位于福建永春五里街，探索全域生态综合体与老醋/佛手茶等生态价值转化。",
    regionKey: "fujian",
  },
  {
    id: "3mtluovuxcnr5",
    name: "一粟一町",
    shortName: "厦门一粟一町",
    clusterId: "cluster-fujian",
    clusterName: "福建",
    province: "福建省",
    city: "厦门",
    lat: 24.685,
    lng: 118.145,
    safeBox: { latMin: 24.648, latMax: 24.752, lngMin: 118.048, lngMax: 118.212 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulvvkn6r5",
    description: "打造福建城乡互惠公社，通过异业互助将八闽乡村风物直连城市社区。",
    regionKey: "fujian",
  },

  // ===== 粤港澳大湾区（3 个官方节点 → 聚合为「粤港澳 · 3 节点」） =====
  {
    id: "3mtluow7pbfr5",
    name: "广州国仁绿洲农场",
    shortName: "广州国仁绿洲",
    clusterId: "cluster-gba",
    clusterName: "粤港澳",
    province: "广东省",
    city: "广州南沙",
    lat: 22.845,
    lng: 113.485,
    safeBox: { latMin: 22.805, latMax: 22.902, lngMin: 113.418, lngMax: 113.522 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulwaa6fr5",
    description: "位于广州南沙黄阁镇，400 亩生态农场链接大湾区城市与岭南沃土。",
    regionKey: "guangdong",
  },
  {
    id: "3mtluovwwqmr5",
    name: "绿手指份额农园",
    shortName: "珠海绿手指农园",
    clusterId: "cluster-gba",
    clusterName: "粤港澳",
    province: "广东省",
    city: "珠海",
    lat: 22.318,
    lng: 113.435,
    safeBox: { latMin: 22.288, latMax: 22.362, lngMin: 113.348, lngMax: 113.492 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulvxvwqr5",
    description: "位于珠海的有机种植与社群共耕CSA农园，常年开展节气市集与自然教育。",
    regionKey: "guangdong",
  },
  {
    id: "3mtluovsukvr5",
    name: "岭南彩园",
    shortName: "香港岭南彩园",
    clusterId: "cluster-gba",
    clusterName: "粤港澳",
    province: "香港特别行政区",
    city: "香港",
    lat: 22.445,
    lng: 114.048,
    safeBox: { latMin: 22.418, latMax: 22.486, lngMin: 113.998, lngMax: 114.112 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulvths6r5",
    description: "香港岭南大学师生与周边长者共创的可持续农耕与食物安全社区。",
    regionKey: "guangdong",
  },

  // ===== 广西（2 个官方节点 → 聚合为「广西 · 2 节点」） =====
  {
    id: "3mtluowcsqmr5",
    name: "广西国仁",
    shortName: "广西国仁",
    clusterId: "cluster-guangxi",
    clusterName: "广西",
    province: "广西壮族自治区",
    city: "南宁",
    lat: 22.838,
    lng: 108.298,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulwdc4er5",
    description: "广西生态农耕学习网络与喀斯特山区可持续发展公益组织。",
    regionKey: "guangxi",
  },
  {
    id: "3mtluowh6y2r5",
    name: "广西公平田野合作社",
    shortName: "广西公平田野",
    clusterId: "cluster-guangxi",
    clusterName: "广西",
    province: "广西壮族自治区",
    city: "南宁",
    lat: 22.796,
    lng: 108.412,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulwhafor5",
    description: "由广西 15+ 生态农场联合运营，搭建 20+ 城乡农友驿站分享安全食材。",
    regionKey: "guangxi",
  },

  // ===== 云南（2 个官方节点 → 聚合为「云南 · 2 节点」） =====
  {
    id: "3mtluovtv2er5",
    name: "云南云丰耕乡生态农业农民专业合作社",
    shortName: "云南云丰耕乡",
    clusterId: "cluster-yunnan",
    clusterName: "云南",
    province: "云南省",
    city: "大理",
    lat: 25.748,
    lng: 100.148,
    // 严格锁定在大理古城—银桥—湾桥—喜洲苍洱坝子平地走廊（绝不落入东侧洱海水面，也绝不上西侧苍山高海拔山脊）
    safeBox: { latMin: 25.684, latMax: 25.842, lngMin: 100.132, lngMax: 100.160 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulvuloer5",
    description: "搭建云南生态有机农业产销消互助社区，修复大地土壤、共享高原风物。",
    regionKey: "yunnan",
  },
  {
    id: "3mtluoweykqr5",
    name: "晶喜庄园",
    shortName: "玉溪晶喜庄园",
    clusterId: "cluster-yunnan",
    clusterName: "云南",
    province: "云南省",
    city: "玉溪澄江",
    lat: 24.675,
    lng: 102.916,
    // 严格锁定在澄江北岸坝子平地，避开南侧抚仙湖水面
    safeBox: { latMin: 24.664, latMax: 24.714, lngMin: 102.878, lngMax: 102.952 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulwf6vdr5",
    description: "抚仙湖畔十二载耕耘而成的 60 亩绿色生态农业与自然教育共生庄园。",
    regionKey: "yunnan",
  },

  // ===== 长三角（2 个官方节点 → 聚合为「长三角 · 2 节点」） =====
  {
    id: "3mtluovrsvor5",
    name: "乐闲谷社区农场",
    shortName: "上海乐闲谷农场",
    clusterId: "cluster-yangtze",
    clusterName: "长三角",
    province: "上海市",
    city: "上海奉贤",
    lat: 30.932,
    lng: 121.456,
    // 严格锁定奉贤内陆村镇平地，避开南侧杭州湾海面
    safeBox: { latMin: 30.898, latMax: 30.972, lngMin: 121.396, lngMax: 121.516 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulvsghtr5",
    description: "上海奉贤柘林海湾村 86 亩朴门自然农业与会员共享菜园。",
    regionKey: "east",
  },
  {
    id: "3mtluowqr4zr5".replace("owqr4zr5", "ovqr4zr5"),
    name: "重庆乡建团队",
    shortName: "重庆乡建团队",
    clusterId: null,
    clusterName: "重庆",
    province: "重庆市",
    city: "重庆北碚",
    lat: 29.822,
    lng: 106.428,
    logoUrl: "https://xjdao.xyz/api/attachments/3n2dpctmulfap",
    description: "依托西南大学中国乡村建设学院与北碚乡建历史遗存，深耕巴渝CSA网络。",
    regionKey: "southwest",
  },
  {
    id: "3mtluow26ptr5",
    name: "村超研究院",
    shortName: "贵州村超研究院",
    clusterId: null,
    clusterName: "贵州榕江",
    province: "贵州省",
    city: "黔东南榕江",
    lat: 25.932,
    lng: 108.522,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulw3bo7r5",
    description: "立足贵州榕江村超IP，探索乡村文体出圈、县域治理与苗侗山野好物共创。",
    regionKey: "southwest",
  },
  {
    id: "3mtluowkfcjr5",
    name: "湖南爱故乡城乡link伙伴网络",
    shortName: "湖南爱故乡网络",
    clusterId: null,
    clusterName: "湖南长沙",
    province: "湖南省",
    city: "长沙",
    lat: 28.136,
    lng: 112.996,
    logoUrl: "https://xjdao.xyz/api/attachments/3mxixgz2jwdbq",
    description: "二十年深耕湖南生态环保、青年乡建人才培养与城乡融合社群建设。",
    regionKey: "hunan",
  },
  {
    id: "3mtluow5hhsr5",
    name: "山西晋土耕耘社会化生态农业产销合作社",
    shortName: "山西晋土耕耘",
    clusterId: null,
    clusterName: "山西运城",
    province: "山西省",
    city: "运城",
    lat: 35.026,
    lng: 111.006,
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulw6dhlr5",
    description: "山西旱作有机农业代表合作社，54 位社员践行「我为人人，人人为我」。",
    regionKey: "shanxi",
  },
  {
    id: "3mtluowdxehr5",
    name: "雅和设计工程学院",
    shortName: "雅和设计工程学院",
    clusterId: null,
    clusterName: "海南",
    province: "海南省",
    city: "海口",
    lat: 19.928,
    lng: 110.318,
    // 严格锁定在海口内陆南侧，避开北侧琼州海峡海面
    safeBox: { latMin: 19.865, latMax: 19.962, lngMin: 110.235, lngMax: 110.392 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulweaehr5",
    description: "以设计赋能城乡发展，深耕海南传统村落保护、民宿活化与在地手作营造。",
    regionKey: "hainan",
  },
  {
    id: "3mtluowaq6er5",
    name: "三和精舍",
    shortName: "三和精舍",
    clusterId: "cluster-yangtze",
    clusterName: "长三角",
    province: "浙江省",
    city: "杭州",
    lat: 30.285,
    lng: 120.065,
    // 避开西湖与钱塘江水面，落点余杭/西溪内陆村镇
    safeBox: { latMin: 30.235, latMax: 30.335, lngMin: 119.985, lngMax: 120.115 },
    logoUrl: "https://xjdao.xyz/api/attachments/3mtlulwbb4ur5",
    description: "乡建DAO荣誉节点，链接江南手作、茶道美育与城乡共修社群。",
    regionKey: "east",
  },
];

// 按地域定制风物商铺模板（确保 30 个节点 × 10 家商户 = 300 家都有接地气的真实风物与实拍图）
const REGIONAL_TEMPLATES = {
  yunnan: [
    { name: "帮帮乡味生活馆", cat: "生态农产", thumb: "/art/prod-loofah.jpg", photo: "/art/real-bangbang-stall.jpg", goods: [["天然老熟丝瓜络清洁刷", "无漂白 2 个装", 3], ["古法物理压榨菜籽油", "500ml 玻璃瓶", 12]] },
    { name: "喜洲古法红糖铺", cat: "美食饮品", thumb: "/art/real-sugar-stall.jpg", photo: "/art/real-sugar-stall.jpg", goods: [["古法连锅老姜红糖块", "300g 牛皮纸包", 6], ["大理玫瑰红糖姜茶", "热饮/袋装", 4]] },
    { name: "山野古树茶寮", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["景迈林下古树普洱散茶", "50g 试饮装", 12], ["炭火陶罐烤茶礼袋", "200g 装", 8]] },
    { name: "苍山菌菇实验室", cat: "生态农产", thumb: "/art/prod-mushroom.jpg", photo: "/art/prod-mushroom.jpg", goods: [["喷水自长平菇生态菌包", "1 盒装", 6], ["苍山风干野生茶树菇", "100g 袋装", 10]] },
    { name: "草木蓝染工坊", cat: "手作器物", thumb: "/art/prod-indigo.jpg", photo: "/art/prod-indigo.jpg", goods: [["板蓝根植物染纯棉方巾", "手工扎染 1 条", 15], ["蓝染粗布随身束口袋", "1 只", 9]] },
    { name: "高黎贡小粒手冲车", cat: "美食饮品", thumb: "/art/prod-coffee.jpg", photo: "/art/prod-coffee.jpg", goods: [["红土蜜处理铁皮卡挂耳", "5 袋盒装", 10], ["高黎贡小农日晒豆", "200g 罐装", 16]] },
    { name: "瓦猫柴烧土陶坊", cat: "手作器物", thumb: "/art/real-pottery-stall.jpg", photo: "/art/real-pottery-stall.jpg", goods: [["松木柴烧粗陶茶杯", "手工拉坯 1 只", 14], ["迷你红泥守屋小瓦猫", "1 尊", 11]] },
    { name: "云岭老种子交换社", cat: "生态农产", thumb: "/art/prod-seed.jpg", photo: "/art/prod-seed.jpg", goods: [["农家自留老品种番茄种", "春播 1 份", 2], ["四季老品种风物盲袋", "3 种组合", 5]] },
    { name: "高原甜糯玉米农社", cat: "生态农产", thumb: "/art/prod-corn.jpg", photo: "/art/real-mumu-corn.jpg", goods: [["高山日照鲜食糯玉米", "真空 3 棒", 6], ["石磨生态全麦面粉", "1kg 袋装", 9]] },
    { name: "洱源梅子酿造小院", cat: "美食饮品", thumb: "/art/real-rice-sign.jpg", photo: "/art/real-rice-sign.jpg", goods: [["古法雕梅青梅果酱", "250g 瓶装", 8], ["陈年生态青梅露", "500ml", 11]] },
  ],
  beijing: [
    { name: "凤凰岭有机时蔬园", cat: "生态农产", thumb: "/art/prod-seed.jpg", photo: "/art/prod-seed.jpg", goods: [["当季无农残时令蔬菜箱", "3kg 精选箱", 14], ["农园自留生菜种子", "2 份装", 3]] },
    { name: "京西石磨杂粮坊", cat: "生态农产", thumb: "/art/prod-corn.jpg", photo: "/art/real-mumu-corn.jpg", goods: [["石磨柴火玉米碴子", "1kg 袋装", 7], ["有机黑小麦全麦粉", "1kg 装", 10]] },
    { name: "山泉散养柴鸡蛋社", cat: "生态农产", thumb: "/art/prod-loofah.jpg", photo: "/art/real-bangbang-stall.jpg", goods: [["林下散养绿壳柴鸡蛋", "15 枚礼盒", 12], ["手编稻草鸡蛋提篮", "1 只", 6]] },
    { name: "镇罗营梯田红薯窑", cat: "美食饮品", thumb: "/art/real-sugar-stall.jpg", photo: "/art/real-sugar-stall.jpg", goods: [["霜降梯田倒蒸红薯干", "300g 袋装", 8], ["古法麦芽红薯糖", "250g 罐装", 7]] },
    { name: "古法盐卤豆腐小院", cat: "美食饮品", thumb: "/art/prod-mushroom.jpg", photo: "/art/prod-mushroom.jpg", goods: [["非转基因黄豆柴火豆干", "260g 装", 6], ["农家发酵腐乳酱", "220g 瓶装", 7]] },
    { name: "京郊杏仁露手作铺", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["山杏仁石磨手冲粉", "300g 罐装", 11], ["野酸枣仁安神茶", "100g 袋装", 9]] },
    { name: "乡建手工植物染社", cat: "手作器物", thumb: "/art/prod-indigo.jpg", photo: "/art/prod-indigo.jpg", goods: [["胡桃青皮植物染帆布包", "1 只", 14], ["艾草手工扎染杯垫", "2 片装", 6]] },
    { name: "金种子手工布艺坊", cat: "手作器物", thumb: "/art/real-pottery-stall.jpg", photo: "/art/real-pottery-stall.jpg", goods: [["乡村绣娘手缝香囊", "艾草填充 1 个", 8], ["老粗布手工茶席", "1 条", 15]] },
    { name: "林下香菇种植共社", cat: "生态农产", thumb: "/art/prod-mushroom.jpg", photo: "/art/prod-mushroom.jpg", goods: [["椴木花菇干货礼袋", "150g 装", 13], ["鲜烤杏鲍菇脆片", "120g 袋装", 7]] },
    { name: "田野烘焙手冲驿站", cat: "美食饮品", thumb: "/art/prod-coffee.jpg", photo: "/art/prod-coffee.jpg", goods: [["社区全麦酸种欧包", "现烤 1 个", 9], ["乡建联名挂耳咖啡", "5 袋装", 10]] },
  ],
  fujian: [
    { name: "屏南高山古村老酒坊", cat: "美食饮品", thumb: "/art/real-sugar-stall.jpg", photo: "/art/real-sugar-stall.jpg", goods: [["古法红曲糯米黄酒", "500ml 陶瓶", 14], ["客家红糖姜母茶膏", "280g 罐装", 9]] },
    { name: "四坪霜降柿饼小院", cat: "生态农产", thumb: "/art/prod-corn.jpg", photo: "/art/prod-corn.jpg", goods: [["高山自然晾晒吊柿饼", "350g 礼盒", 11], ["古村生态高山米", "2kg 袋装", 10]] },
    { name: "永春古法老醋手作社", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["陶缸陈酿永春老醋", "500ml 瓶装", 12], ["老醋浸泡黑豆", "240g 罐装", 7]] },
    { name: "武夷闽东白茶茶寮", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["荒野老寿眉茶饼", "100g 饼", 15], ["炭焙佛手乌龙试饮", "50g 装", 9]] },
    { name: "仙游林下羊肚菌社", cat: "生态农产", thumb: "/art/prod-mushroom.jpg", photo: "/art/prod-mushroom.jpg", goods: [["生态干制羊肚菌", "50g 罐装", 18], ["钟山古法紫米", "1kg 袋装", 8]] },
    { name: "闽地竹编器物工坊", cat: "手作器物", thumb: "/art/real-pottery-stall.jpg", photo: "/art/real-pottery-stall.jpg", goods: [["老匠人细篾茶滤", "手工编织 1 只", 10], ["便携竹编野餐果篮", "1 只", 16]] },
    { name: "霞浦海风紫菜共社", cat: "生态农产", thumb: "/art/prod-loofah.jpg", photo: "/art/prod-loofah.jpg", goods: [["头水免洗烘烤紫菜", "100g 罐装", 9], ["渔村手晒虾皮干", "150g 装", 10]] },
    { name: "八闽老种稻米公社", cat: "生态农产", thumb: "/art/prod-seed.jpg", photo: "/art/prod-seed.jpg", goods: [["自然农法红米糙米", "1.5kg 装", 9], ["乡土老种蔬菜种子", "3 包组合", 4]] },
    { name: "土楼草木染布坊", cat: "手作器物", thumb: "/art/prod-indigo.jpg", photo: "/art/prod-indigo.jpg", goods: [["客家蓝靛手工围巾", "1 条", 16], ["植物染手作书衣", "1 件", 9]] },
    { name: "山海游学风物咖啡馆", cat: "美食饮品", thumb: "/art/prod-coffee.jpg", photo: "/art/prod-coffee.jpg", goods: [["闽南橘皮冷萃挂耳", "6 袋装", 11], ["古早味手工花生酥", "250g 盒装", 7]] },
  ],
  guangdong: [
    { name: "岭南荔枝蜜蜂农社", cat: "美食饮品", thumb: "/art/real-sugar-stall.jpg", photo: "/art/real-sugar-stall.jpg", goods: [["头茬荔枝花原生态蜜", "500g 瓶装", 14], ["陈皮老冰糖炖柠檬", "300g 罐装", 9]] },
    { name: "南沙新垦莲藕合作社", cat: "生态农产", thumb: "/art/prod-corn.jpg", photo: "/art/prod-corn.jpg", goods: [["生态手磨纯莲藕粉", "350g 罐装", 11], ["咸淡水粉糯老莲藕", "2kg 现挖装", 10]] },
    { name: "珠江口有机菜园社", cat: "生态农产", thumb: "/art/prod-seed.jpg", photo: "/art/prod-seed.jpg", goods: [["岭南当季有机菜心箱", "2.5kg 装", 12], ["阳台香草生态种苗", "3 盆装", 7]] },
    { name: "新会陈皮古法晒场", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["五年自然陈化陈皮", "50g 铁罐", 15], ["小青柑古树熟普", "6 颗礼盒", 13]] },
    { name: "大湾区香云纱手作坊", cat: "手作器物", thumb: "/art/prod-indigo.jpg", photo: "/art/prod-indigo.jpg", goods: [["薯莨染香云纱丝巾", "1 条", 19], ["植物染手工零钱包", "1 只", 9]] },
    { name: "岭南古法酱油酿造社", cat: "美食饮品", thumb: "/art/prod-loofah.jpg", photo: "/art/prod-loofah.jpg", goods: [["天然晒露头抽酱油", "500ml 瓶装", 11], ["农家豆豉鲮鱼辣酱", "240g 罐装", 8]] },
    { name: "海风生态菌菇棚", cat: "生态农产", thumb: "/art/prod-mushroom.jpg", photo: "/art/prod-mushroom.jpg", goods: [["有机赤松茸干菇", "100g 袋装", 13], ["鲜采秀珍菇生态包", "1 盒", 7]] },
    { name: "粤式石湾柴烧茶器坊", cat: "手作器物", thumb: "/art/real-pottery-stall.jpg", photo: "/art/real-pottery-stall.jpg", goods: [["手作粗陶功夫茶壶", "1 把", 18], ["柴烧品茗杯", "1 只", 10]] },
    { name: "岭南山林手冲驿站", cat: "美食饮品", thumb: "/art/prod-coffee.jpg", photo: "/art/prod-coffee.jpg", goods: [["陈皮特调拼配挂耳", "5 袋装", 11], ["古法炒米姜茶", "200g 罐装", 8]] },
    { name: "湾区农友互助杂货铺", cat: "生态农产", thumb: "/art/real-rice-sign.jpg", photo: "/art/real-rice-sign.jpg", goods: [["丝苗生态新米", "2.5kg 装", 12], ["天然老丝瓜络清洁刷", "2 个装", 4]] },
  ],
  guangxi: [
    { name: "喀斯特山泉沃柑园", cat: "生态农产", thumb: "/art/prod-corn.jpg", photo: "/art/prod-corn.jpg", goods: [["不打蜡树熟生态沃柑", "3kg 礼箱", 12], ["手工柴火橘皮糖", "200g 装", 6]] },
    { name: "永福低温烤罗汉果社", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["生态低温烘焙罗汉果", "6 枚礼盒", 9], ["六堡陈茶小方砖", "100g 装", 13]] },
    { name: "壮乡古法红糖作坊", cat: "美食饮品", thumb: "/art/real-sugar-stall.jpg", photo: "/art/real-sugar-stall.jpg", goods: [["手砍甘蔗连锅老红糖", "350g 装", 7], ["桂花红糖块", "300g 装", 8]] },
    { name: "广西老品种稻米社", cat: "生态农产", thumb: "/art/prod-seed.jpg", photo: "/art/prod-seed.jpg", goods: [["梯田生态红香米", "2kg 袋装", 11], ["农家自留老豆种", "2 份装", 4]] },
    { name: "瑶山古法草木染坊", cat: "手作器物", thumb: "/art/prod-indigo.jpg", photo: "/art/prod-indigo.jpg", goods: [["壮锦纹植物染桌旗", "1 条", 16], ["天然蓝染帆布袋", "1 只", 10]] },
    { name: "百色山野菌菇合作社", cat: "生态农产", thumb: "/art/prod-mushroom.jpg", photo: "/art/prod-mushroom.jpg", goods: [["十万大山干香菇", "150g 装", 11], ["生态黑木耳干货", "150g 装", 9]] },
    { name: "钦州坭兴陶手作小院", cat: "手作器物", thumb: "/art/real-pottery-stall.jpg", photo: "/art/real-pottery-stall.jpg", goods: [["坭兴陶手作主人杯", "1 只", 16], ["迷你插花小陶瓶", "1 只", 11]] },
    { name: "桂南山茶油压榨坊", cat: "生态农产", thumb: "/art/prod-loofah.jpg", photo: "/art/prod-loofah.jpg", goods: [["头道冷榨野生山茶油", "500ml 瓶装", 18], ["茶枯天然洗发粉", "200g 装", 6]] },
    { name: "南宁农友手冲咖啡车", cat: "美食饮品", thumb: "/art/prod-coffee.jpg", photo: "/art/prod-coffee.jpg", goods: [["桂花蜜处理手冲挂耳", "5 袋装", 10], ["生态百香果果脯", "200g 装", 7]] },
    { name: "公平田野城乡驿站", cat: "生态农产", thumb: "/art/real-rice-sign.jpg", photo: "/art/real-rice-sign.jpg", goods: [["PGS 认证生态杂粮礼袋", "4 种组合", 13], ["农家柴火酸笋酱", "280g 瓶装", 7]] },
  ],
  southwest: [
    { name: "榕江村超酸汤非遗坊", cat: "美食饮品", thumb: "/art/real-sugar-stall.jpg", photo: "/art/real-sugar-stall.jpg", goods: [["苗家野生小番茄红酸汤", "500ml 瓶装", 9], ["木姜子油蘸水礼盒", "2 瓶装", 8]] },
    { name: "黔东南糯米甜酒社", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["高山禾晾糯米酒", "500ml 装", 11], ["古法柴火炒米茶", "250g 罐装", 7]] },
    { name: "巴渝青花椒生态庄园", cat: "生态农产", thumb: "/art/prod-seed.jpg", photo: "/art/prod-seed.jpg", goods: [["江津九叶青生态花椒", "150g 罐装", 9], ["鲜榨藤椒冷压油", "250ml 瓶装", 11]] },
    { name: "苗岭蜡染手作工坊", cat: "手作器物", thumb: "/art/prod-indigo.jpg", photo: "/art/prod-indigo.jpg", goods: [["非遗蜂蜡手绘蓝染方巾", "1 条", 16], ["蜡染手作帆布书包", "1 只", 18]] },
    { name: "北碚缙云山野茶社", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["缙云毛峰生态春茶", "50g 罐装", 13], ["老荫茶消暑叶", "150g 袋装", 6]] },
    { name: "乌江山林菌菇合作社", cat: "生态农产", thumb: "/art/prod-mushroom.jpg", photo: "/art/prod-mushroom.jpg", goods: [["竹荪生态干货", "60g 罐装", 14], ["深山干鸡枞菌油", "220g 瓶装", 12]] },
    { name: "西南老品种玉米坊", cat: "生态农产", thumb: "/art/prod-corn.jpg", photo: "/art/prod-corn.jpg", goods: [["七彩老品种花糯玉米", "3 棒装", 7], ["古法石磨苞谷面", "1kg 袋装", 7]] },
    { name: "荣昌土陶柴烧器物社", cat: "手作器物", thumb: "/art/real-pottery-stall.jpg", photo: "/art/real-pottery-stall.jpg", goods: [["手作土陶泡菜坛（迷你）", "1 只", 15], ["柴烧粗陶茶碗", "1 只", 11]] },
    { name: "山城社区手冲豆工坊", cat: "美食饮品", thumb: "/art/prod-coffee.jpg", photo: "/art/prod-coffee.jpg", goods: [["西南小农拼配挂耳", "5 袋装", 10], ["老红糖麻花", "260g 袋装", 6]] },
    { name: "巴渝乡建风物小铺", cat: "生态农产", thumb: "/art/prod-loofah.jpg", photo: "/art/prod-loofah.jpg", goods: [["农家手工菜籽油", "500ml 装", 12], ["竹纤维生态洗碗巾", "3 条装", 5]] },
  ],
  shanxi: [
    { name: "晋土旱作老麦面坊", cat: "生态农产", thumb: "/art/prod-corn.jpg", photo: "/art/prod-corn.jpg", goods: [["旱作红冬麦石磨全麦粉", "2kg 袋装", 10], ["沁州黄生态小米", "1.5kg 装", 11]] },
    { name: "山西手工老陈醋社", cat: "美食饮品", thumb: "/art/real-sugar-stall.jpg", photo: "/art/real-sugar-stall.jpg", goods: [["五年夏伏晒手工老陈醋", "500ml 陶瓶", 13], ["老陈醋泡核桃仁", "260g 罐装", 9]] },
    { name: "中条山野核桃合作社", cat: "生态农产", thumb: "/art/prod-seed.jpg", photo: "/art/prod-seed.jpg", goods: [["薄皮原味纸皮核桃", "500g 袋装", 10], ["古法压榨核桃油", "250ml 瓶装", 15]] },
    { name: "黄土高原杂粮杂豆社", cat: "生态农产", thumb: "/art/prod-loofah.jpg", photo: "/art/prod-loofah.jpg", goods: [["生态有机绿豆/红豆组合", "1.5kg 装", 9], ["手工空心挂面", "500g 礼捆", 7]] },
    { name: "晋南枣花原蜜小院", cat: "美食饮品", thumb: "/art/real-sugar-stall.jpg", photo: "/art/real-sugar-stall.jpg", goods: [["吕梁枣花自然成熟蜜", "500g 瓶装", 13], ["柴火蒸制金丝红枣干", "400g 袋装", 8]] },
    { name: "太行山连翘生态茶坊", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["野生连翘叶青茶", "80g 罐装", 10], ["沙棘果干茶饮", "150g 罐装", 9]] },
    { name: "平遥传统粗布织染社", cat: "手作器物", thumb: "/art/prod-indigo.jpg", photo: "/art/prod-indigo.jpg", goods: [["手织老粗布方巾", "1 条", 11], ["草木染棉麻茶垫", "2 片装", 7]] },
    { name: "晋地黑釉土陶工坊", cat: "手作器物", thumb: "/art/real-pottery-stall.jpg", photo: "/art/real-pottery-stall.jpg", goods: [["手工黑釉粗陶茶盏", "1 只", 14], ["传统陶制醋壶", "1 只", 12]] },
    { name: "五台山台蘑生态社", cat: "生态农产", thumb: "/art/prod-mushroom.jpg", photo: "/art/prod-mushroom.jpg", goods: [["风干生态香菇礼袋", "150g 装", 12], ["菌菇鲜味酱", "220g 罐装", 8]] },
    { name: "运城农社烘焙小站", cat: "美食饮品", thumb: "/art/prod-coffee.jpg", photo: "/art/prod-coffee.jpg", goods: [["老麦酵头手工饼干", "220g 盒装", 7], ["枣香燕麦咖啡挂耳", "5 袋装", 10]] },
  ],
  hunan: [
    { name: "湘西山茶油古法榨坊", cat: "生态农产", thumb: "/art/prod-loofah.jpg", photo: "/art/prod-loofah.jpg", goods: [["木榨野生山茶油", "500ml 瓶装", 17], ["手工茶籽洁面皂", "1 块", 6]] },
    { name: "安化荒野黑茶茶寮", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["手筑茯砖黑茶", "150g 装", 13], ["野生莓茶嫩芽", "60g 罐装", 11]] },
    { name: "洞庭生态莲子合作社", cat: "生态农产", thumb: "/art/prod-seed.jpg", photo: "/art/prod-seed.jpg", goods: [["手剥无硫湘莲干", "300g 罐装", 11], ["生态新产红米", "2kg 装", 10]] },
    { name: "湘南柴火红糖小院", cat: "美食饮品", thumb: "/art/real-sugar-stall.jpg", photo: "/art/real-sugar-stall.jpg", goods: [["农家古法姜汁红糖", "300g 装", 7], ["手工紫苏杨梅干", "220g 罐装", 8]] },
    { name: "雪峰山野生菌菇社", cat: "生态农产", thumb: "/art/prod-mushroom.jpg", photo: "/art/prod-mushroom.jpg", goods: [["山野干冬菇", "150g 袋装", 12], ["生态笋干菜", "250g 袋装", 8]] },
    { name: "湘西土家蓝染织锦坊", cat: "手作器物", thumb: "/art/prod-indigo.jpg", photo: "/art/prod-indigo.jpg", goods: [["西兰卡普手工零钱包", "1 只", 12], ["植物蓝染桌布", "1 条", 16]] },
    { name: "长沙铜官窑手作陶社", cat: "手作器物", thumb: "/art/real-pottery-stall.jpg", photo: "/art/real-pottery-stall.jpg", goods: [["铜官釉下彩茶杯", "1 只", 15], ["手工陶制花器", "1 只", 14]] },
    { name: "浏阳蒸菜干货农社", cat: "生态农产", thumb: "/art/prod-corn.jpg", photo: "/art/prod-corn.jpg", goods: [["柴火自制豆豉辣椒酱", "260g 瓶装", 7], ["日晒手工红薯粉", "500g 袋装", 6]] },
    { name: "岳麓乡建手冲驿站", cat: "美食饮品", thumb: "/art/prod-coffee.jpg", photo: "/art/prod-coffee.jpg", goods: [["湘南橘香挂耳咖啡", "5 袋装", 10], ["手作芝麻豆子茶", "200g 装", 7]] },
    { name: "爱故乡城乡风物站", cat: "生态农产", thumb: "/art/real-rice-sign.jpg", photo: "/art/real-rice-sign.jpg", goods: [["乡建共创四季风物袋", "3 种组合", 12], ["手作艾草驱蚊包", "2 个装", 5]] },
  ],
  east: [
    { name: "江南稻鸭共生新米社", cat: "生态农产", thumb: "/art/prod-seed.jpg", photo: "/art/prod-seed.jpg", goods: [["稻鸭共生生态国庆稻", "2.5kg 袋装", 13], ["手工现磨黑米糕粉", "500g 装", 7]] },
    { name: "西湖龙井生态茶园", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["雨前生态手炒绿茶", "50g 罐装", 16], ["桂花九曲红梅", "60g 罐装", 13]] },
    { name: "奉贤海湾生态瓜果社", cat: "生态农产", thumb: "/art/prod-corn.jpg", photo: "/art/prod-corn.jpg", goods: [["朴门自然农法时蔬箱", "3kg 装", 14], ["农家生态甜玉米", "4 棒装", 7]] },
    { name: "太湖古法酿造酱园", cat: "美食饮品", thumb: "/art/real-sugar-stall.jpg", photo: "/art/real-sugar-stall.jpg", goods: [["手工冬酿桂花米露", "500ml 瓶装", 11], ["古法日晒黄豆酱", "280g 瓶装", 7]] },
    { name: "江南草木蓝印花布坊", cat: "手作器物", thumb: "/art/prod-indigo.jpg", photo: "/art/prod-indigo.jpg", goods: [["非遗蓝印花布茶巾", "1 条", 12], ["手工扎染帆布托特包", "1 只", 15]] },
    { name: "龙泉青瓷手作器物社", cat: "手作器物", thumb: "/art/real-pottery-stall.jpg", photo: "/art/real-pottery-stall.jpg", goods: [["手工拉坯青瓷品茗杯", "1 只", 17], ["柴烧素雅香插", "1 件", 9]] },
    { name: "莫干山林下菌菇坊", cat: "生态农产", thumb: "/art/prod-mushroom.jpg", photo: "/art/prod-mushroom.jpg", goods: [["生态鲜烤香菇脆", "120g 罐装", 8], ["天目山嫩竹笋干", "200g 袋装", 10]] },
    { name: "良渚乡创咖啡烘焙社", cat: "美食饮品", thumb: "/art/prod-coffee.jpg", photo: "/art/prod-coffee.jpg", goods: [["江南梅子冷萃挂耳", "5 袋装", 11], ["全麦桂花司康", "4 枚盒装", 9]] },
    { name: "浙北丝瓜络环保手作", cat: "生态农产", thumb: "/art/prod-loofah.jpg", photo: "/art/prod-loofah.jpg", goods: [["天然丝瓜络洗碗擦", "3 片装", 4], ["冷制橄榄手工皂", "1 块", 7]] },
    { name: "长三角城乡互助站", cat: "生态农产", thumb: "/art/real-rice-sign.jpg", photo: "/art/real-rice-sign.jpg", goods: [["节气风物体验礼盒", "3 件组合", 12], ["手绘乡土明信片册", "1 套", 6]] },
  ],
  hainan: [
    { name: "琼岛热带果园蜜坊", cat: "美食饮品", thumb: "/art/real-sugar-stall.jpg", photo: "/art/real-sugar-stall.jpg", goods: [["橡胶花百花原蜜", "500g 瓶装", 13], ["海岛古法老椰子糖", "260g 罐装", 7]] },
    { name: "兴隆小农炭焙咖啡社", cat: "美食饮品", thumb: "/art/prod-coffee.jpg", photo: "/art/prod-coffee.jpg", goods: [["兴隆罗布斯塔炭焙豆", "200g 袋装", 13], ["椰香冷萃挂耳包", "5 袋装", 10]] },
    { name: "五指山雨林野生茶寮", cat: "美食饮品", thumb: "/art/prod-tea.jpg", photo: "/art/prod-tea.jpg", goods: [["五指山大叶种生态红茶", "60g 罐装", 14], ["鹧鸪茶清润叶片", "80g 罐装", 8]] },
    { name: "黎族传统织锦染艺坊", cat: "手作器物", thumb: "/art/prod-indigo.jpg", photo: "/art/prod-indigo.jpg", goods: [["植物染黎锦杯垫", "2 片装", 9], ["手工藤编斜挎包", "1 只", 16]] },
    { name: "文昌冷榨初榨椰油社", cat: "生态农产", thumb: "/art/prod-loofah.jpg", photo: "/art/prod-loofah.jpg", goods: [["冷榨初榨有机椰子油", "350ml 玻璃瓶", 15], ["椰壳手工皂托", "1 个", 5]] },
    { name: "海岛火山口白胡椒社", cat: "生态农产", thumb: "/art/prod-seed.jpg", photo: "/art/prod-seed.jpg", goods: [["生态日晒白胡椒粒", "150g 罐装", 10], ["热带香草盆栽种", "2 份装", 4]] },
    { name: "琼南古村柴烧陶坊", cat: "手作器物", thumb: "/art/real-pottery-stall.jpg", photo: "/art/real-pottery-stall.jpg", goods: [["黎陶手工拉坯茶杯", "1 只", 15], ["火山岩手作茶盘", "1 块", 18]] },
    { name: "陵水生态鲜玉米农社", cat: "生态农产", thumb: "/art/prod-corn.jpg", photo: "/art/prod-corn.jpg", goods: [["海岛水果甜玉米", "4 棒真空装", 8], ["日晒芒果干无添加", "200g 袋装", 9]] },
    { name: "雨林灵芝生态菌棚", cat: "生态农产", thumb: "/art/prod-mushroom.jpg", photo: "/art/prod-mushroom.jpg", goods: [["椴木紫灵芝切片", "80g 罐装", 16], ["生态黑鸡枞菌干", "100g 袋装", 12]] },
    { name: "琼崖乡建风物展亭", cat: "生态农产", thumb: "/art/real-rice-sign.jpg", photo: "/art/real-rice-sign.jpg", goods: [["海岛黄灯笼辣椒酱", "220g 瓶装", 7], ["古村活化设计手账本", "1 册", 9]] },
  ],
};

// 确定性伪随机（保证多实例 Serverless 与刷新下 300 家商户坐标和初始热度完全一致，不乱跳）
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

const OWNER_NAMES = ["阿禾", "晓芸", "岩温", "杨阿叔", "林生", "阿月", "老周", "段师傅", "小满", "陈大姐", "阿鹏", "明远"];

// 按节点所在城市生成贴合当地地貌的真实感村镇门牌地址（后续接入真实商户地址时直接替换对应记录）
const STREET_BANKS = {
  dali: [
    "大理市喜洲镇四方街南巷 18 号",
    "大理市银桥镇马久邑村田园路 42 号",
    "大理市湾桥镇古生村村口 9 号",
    "大理市大理镇才村环西路 27 号",
    "大理市喜洲镇周城村染坊巷 15 号",
    "大理市银桥镇磻溪村稻田驿站 6 号",
    "大理市大理镇龙龛村古道西街 31 号",
    "大理市湾桥镇中庄村生态合作社院 11 号",
    "大理市喜洲镇沙村老集街 23 号",
    "大理市大理镇下鸡邑村农创小院 8 号",
  ],
  yuxi: [
    "玉溪市澄江市凤麓街道揽秀路 24 号",
    "玉溪市澄江市龙街街道广龙小镇南巷 16 号",
    "玉溪市澄江市右所镇小西村田埂路 19 号",
    "玉溪市澄江市右所镇吉花村生态园 7 号",
    "玉溪市澄江市凤麓街道仪凤社区荷塘巷 33 号",
    "玉溪市澄江市右所镇旧城村农艺坊 12 号",
    "玉溪市澄江市龙街街道万海社区绿道 28 号",
    "玉溪市澄江市九村镇东山村合作社 5 号",
    "玉溪市澄江市凤麓街道仙湖路北段 41 号",
    "玉溪市澄江市右所镇补益村茶园院 14 号",
  ],
  beijing: [
    "海淀区苏家坨镇后沙涧村东口 12 号",
    "昌平区兴寿镇辛庄村创业街 26 号",
    "顺义区赵全营镇北郎中村合作社 5 号",
    "平谷区镇罗营镇下营村梯田路 19 号",
    "海淀区上庄镇常乐村农园北巷 8 号",
    "昌平区崔村镇香堂村文化街 34 号",
    "通州区宋庄镇小堡村南街 21 号",
    "丰台区王佐镇怪村生态农场路 14 号",
    "怀柔区桥梓镇北宅村核桃巷 7 号",
    "海淀区苏家坨镇柳林村田间小院 16 号",
  ],
  fujian: [
    "宁德市屏南县熙岭乡四坪村古巷 16 号",
    "宁德市屏南县双溪镇北村文创老街 28 号",
    "泉州市永春县五里街镇古街中段 34 号",
    "莆田市仙游县钟山镇朗桥村米坊路 11 号",
    "福州市闽侯县上街镇侯官村榕树巷 9 号",
    "厦门市同安区莲花镇军营村茶山路 22 号",
    "宁德市屏南县甘棠乡漈下村廊桥旁 6 号",
    "泉州市永春县岵山镇塘溪村荔枝巷 19 号",
    "莆田市仙游县度尾镇洋坂村果园路 15 号",
    "福州市闽侯县荆溪镇关中村农创院 13 号",
  ],
  guangzhou: [
    "广州市南沙区黄阁镇大井村田心路 22 号",
    "广州市南沙区东涌镇马克村水乡街 29 号",
    "广州市番禺区石楼镇大岭村菩山路 17 号",
    "广州市南沙区榄核镇湴湄村果林路 21 号",
    "广州市南沙区横沥镇冯马一村田园巷 14 号",
    "广州市南沙区大岗镇放马村绿道 8 号",
    "广州市南沙区东涌镇大稳村瓜果长廊 19 号",
    "广州市番禺区化龙镇潭山村古巷 12 号",
    "广州市南沙区黄阁镇莲溪村农创院 6 号",
    "广州市南沙区榄核镇绿村生态园 31 号",
  ],
  zhuhai: [
    "珠海市香洲区唐家湾镇会同村北巷 8 号",
    "珠海市斗门区斗门镇南门村古街 35 号",
    "珠海市斗门区莲洲镇耕管村稻田巷 6 号",
    "珠海市斗门区莲洲镇石龙村果园路 18 号",
    "珠海市香洲区唐家湾镇淇澳社区南街 15 号",
    "珠海市斗门区斗门镇排山村古巷 24 号",
    "珠海市斗门区乾务镇网山村农社 11 号",
    "珠海市香洲区南屏镇北山正街 27 号",
    "珠海市斗门区莲洲镇三冲村田心路 9 号",
    "珠海市金湾区红旗镇沙脊村生态园 13 号",
  ],
  hongkong: [
    "新界元朗锦田水头村农社 12 号",
    "新界粉岭坪輋生态耕作园 14 号",
    "新界屯门蓝地大街田园坊 8 号",
    "新界元朗八乡上村市集院 19 号",
    "新界大埔林村放马莆农园 6 号",
    "新界上水古洞北生态农社 23 号",
    "新界元朗新田米埔村稻香路 11 号",
    "新界屯门虎地岭南共耕园 5 号",
    "新界粉岭龙跃头老围巷 17 号",
    "新界元朗厦村市古巷 9 号",
  ],
  guangxi: [
    "南宁市西乡塘区石埠街道忠良村田园巷 18 号",
    "南宁市邕宁区蒲庙镇孟莲村果园路 25 号",
    "南宁市青秀区南阳镇古岳坡文创街 11 号",
    "南宁市武鸣区双桥镇伊岭村山泉巷 9 号",
    "南宁市良庆区那马镇坛板坡农社 16 号",
    "南宁市兴宁区三塘镇围村稻香路 32 号",
    "南宁市西乡塘区美丽南方忠良街 14 号",
    "南宁市青秀区刘圩镇三籁村合作社 7 号",
    "南宁市邕宁区中和镇那例村红糖坊 20 号",
    "南宁市武鸣区锣圩镇清凤村生态园 13 号",
  ],
  shanghai: [
    "奉贤区柘林镇海湾村农垦路 36 号",
    "奉贤区青村镇吴房村桃源巷 14 号",
    "奉贤区庄行镇潘垫村菜花街 19 号",
    "奉贤区南桥镇沈陆村稻香路 22 号",
    "奉贤区金汇镇明星村生态园 9 号",
    "奉贤区四团镇小荡村田园路 17 号",
    "奉贤区奉城镇洪西村合作社 11 号",
    "奉贤区柘林镇迎龙村河畔巷 28 号",
    "奉贤区青村镇李窑村农创院 6 号",
    "奉贤区南桥镇杨王村文化街 15 号",
  ],
  hangzhou: [
    "杭州市余杭区径山镇小古城村茶园路 11 号",
    "杭州市西湖区龙坞茶镇慈母桥村 28 号",
    "杭州市余杭区黄湖镇青山村手作坊 7 号",
    "杭州市西湖区双浦镇铜鉴湖村农社 15 号",
    "杭州市余杭区百丈镇溪口村竹艺街 31 号",
    "杭州市西湖区转塘街道外桐坞村画廊巷 12 号",
    "杭州市余杭区瓶窑镇塘埠村果园路 19 号",
    "杭州市余杭区鸬鸟镇山沟沟村山泉路 8 号",
    "杭州市西湖区梅家坞村茶香路 24 号",
    "杭州市余杭区中泰街道紫荆村竹笛街 16 号",
  ],
  chongqing: [
    "北碚区柳荫镇东升村研学路 16 号",
    "北碚区金刚碑古村老街 24 号",
    "北碚区静观镇中华村蜡梅街 8 号",
    "北碚区金刀峡镇偏岩古镇西街 27 号",
    "北碚区东阳街道西山坪果园 11 号",
    "北碚区澄江镇五一村生态园 19 号",
    "北碚区天府镇文星村农社 14 号",
    "北碚区水土街道屋基村稻田巷 6 号",
    "北碚区施家梁镇三胜村合作社 22 号",
    "北碚区三圣镇茅庵村林下小院 9 号",
  ],
  guizhou: [
    "黔东南州榕江县古州镇车民街道村超巷 12 号",
    "黔东南州榕江县忠诚镇盘踅村稻田路 19 号",
    "黔东南州榕江县栽麻镇大利侗寨鼓楼旁 5 号",
    "黔东南州榕江县平永镇平永村茶山路 15 号",
    "黔东南州榕江县八开镇摆水村蓝染坊 21 号",
    "黔东南州榕江县三江乡脚车村农社 8 号",
    "黔东南州榕江县崇义乡大塘村果园巷 14 号",
    "黔东南州榕江县朗洞镇平地村古巷 26 号",
    "黔东南州榕江县塔石瑶族水族乡怎东村 11 号",
    "黔东南州榕江县古州镇口寨村合作社 17 号",
  ],
  hunan: [
    "长沙市长沙县开慧镇锡福村田园路 18 号",
    "长沙市望城区铜官街道彩陶源村老街 29 号",
    "长沙市宁乡市灰汤镇金农村农创院 12 号",
    "长沙市浏阳市大围山镇楚东村茶园巷 7 号",
    "长沙市岳麓区莲花镇五丰村稻田路 23 号",
    "长沙市长沙县金井镇湘丰村茶香街 15 号",
    "长沙市望城区靖港镇芦江社区古巷 34 号",
    "长沙市浏阳市张坊镇田溪村竹林路 9 号",
    "长沙市宁乡市巷子口镇联花村合作社 16 号",
    "长沙市长沙县果园镇浔龙河村生态街 21 号",
  ],
  shanxi: [
    "运城市永济市蒲州镇寨子村农协院 12 号",
    "运城市临猗县耽子镇后土村果园路 28 号",
    "运城市盐湖区解州镇常平村老麦巷 15 号",
    "运城市万荣县汉薛镇南景村窑洞院 9 号",
    "运城市芮城县风陵渡镇西王村麦田路 22 号",
    "运城市平陆县张店镇风口村核桃街 17 号",
    "运城市永济市韩阳镇韩阳村手作坊 6 号",
    "运城市临猗县嵋阳镇祁家坡村合作社 19 号",
    "运城市夏县泗交镇王家河村山谷路 11 号",
    "运城市盐湖区安邑街道东王村磨坊巷 25 号",
  ],
  hainan: [
    "海口市秀英区石山镇施茶村火山巷 14 号",
    "海口市琼山区旧州镇雅秀村椰林路 22 号",
    "海口市龙华区新坡镇仁里村田洋街 9 号",
    "海口市美兰区大致坡镇美贴村莲塘路 18 号",
    "海口市琼山区三门坡镇龙马村荔枝路 33 号",
    "海口市秀英区永兴镇冯塘绿园村 7 号",
    "海口市龙华区遵谭镇东谭村古村路 16 号",
    "海口市美兰区演丰镇瑶城村红树林旁 12 号",
    "海口市琼山区云龙镇长泰村生态园 25 号",
    "海口市秀英区石山镇美社村古巷 11 号",
  ],
};

const PHONE_PREFIXES = ["138", "139", "158", "186", "136", "159", "188", "137"];

function buildDemoPhone(nodeId, idx) {
  const rA = hashSeed(`${nodeId}-phone-a-${idx}`);
  const rB = hashSeed(`${nodeId}-phone-b-${idx}`);
  const p = PHONE_PREFIXES[Math.floor(rA * PHONE_PREFIXES.length)];
  const mid = String(1000 + Math.floor(rA * 8999));
  const tail = String(1000 + Math.floor(rB * 8999));
  return `${p}-${mid}-${tail}`;
}

function buildConcreteAddress(node, idx) {
  let bankKey = node.regionKey;
  if (node.id === "3mtluovtv2er5") bankKey = "dali";
  else if (node.id === "3mtluoweykqr5") bankKey = "yuxi";
  else if (node.id === "3mtluovrsvor5") bankKey = "shanghai";
  else if (node.id === "3mtluowaq6er5") bankKey = "hangzhou";
  else if (node.id === "3mtluow7pbfr5") bankKey = "guangzhou";
  else if (node.id === "3mtluovwwqmr5") bankKey = "zhuhai";
  else if (node.id === "3mtluovsukvr5") bankKey = "hongkong";
  else if (node.province === "重庆市") bankKey = "chongqing";
  else if (node.province === "贵州省") bankKey = "guizhou";
  const bank = STREET_BANKS[bankKey] || STREET_BANKS.beijing;
  const street = bank[idx % bank.length];
  return `${node.province}${street}`;
}

export function generateSeededMerchants() {
  const merchants = [];

  OFFICIAL_NODES.forEach((node, nIdx) => {
    const pool = REGIONAL_TEMPLATES[node.regionKey] || REGIONAL_TEMPLATES.beijing;

    for (let i = 0; i < 10; i++) {
      const tpl = pool[i % pool.length];
      // 保留云南节点第 1 家为 stall-puhan（帮帮乡味生活馆），确保线下 ESP32 硬件脉冲 100% 兼容不变
      const isFlagshipHardware = node.id === "3mtluovtv2er5" && i === 0;
      const id = isFlagshipHardware ? "stall-puhan" : `m-${node.id.slice(-6)}-${i + 1}`;

      const r1 = hashSeed(`${node.id}-lat-${i}`);
      const r2 = hashSeed(`${node.id}-lng-${i}`);
      const r3 = hashSeed(`${node.id}-heat-${i}`);
      const r4 = hashSeed(`${node.id}-days-${i}`);

      let lat;
      let lng;
      if (node.safeBox) {
        // 临湖/沿海/高山区节点严格约束在平地安全矩形内（采用分层网格 + 轻抖动，确保 10 家均匀铺开、绝不入湖/入海/上雪山）
        const cols = 2;
        const rows = 5;
        const row = Math.floor(i / cols);
        const col = i % cols;
        const uLat = (row + 0.25 + r1 * 0.5) / rows;
        const uLng = (col + 0.22 + r2 * 0.56) / cols;
        lat = +(node.safeBox.latMin + uLat * (node.safeBox.latMax - node.safeBox.latMin)).toFixed(5);
        lng = +(node.safeBox.lngMin + uLng * (node.safeBox.lngMax - node.safeBox.lngMin)).toFixed(5);
      } else {
        // 内陆平原/城镇节点在节点周边 1.5–3.5 km 内自然散落，避免落入高山或远郊水域
        const angle = (i / 10) * Math.PI * 2 + r1 * 0.5;
        const distLat = 0.012 + r2 * 0.022;
        const distLng = (0.014 + r1 * 0.026) / Math.max(0.5, Math.cos((node.lat * Math.PI) / 180));
        lat = +(node.lat + Math.sin(angle) * distLat).toFixed(5);
        lng = +(node.lng + Math.cos(angle) * distLng).toFixed(5);
      }

      // 让不同节点与不同商户呈现真实的梯度热度（部分旺店 14–19，部分温润 6–12）
      const nodePopularityBoost = (hashSeed(node.id) - 0.35) * 6.5;
      const heat = +Math.max(3.5, Math.min(22, 6.2 + r3 * 11.5 + nodePopularityBoost)).toFixed(1);
      const daysAgo = isFlagshipHardware ? 0 : Math.floor(r4 * 4);
      const ownerName = OWNER_NAMES[(nIdx * 3 + i) % OWNER_NAMES.length];

      // 同省多节点时给店名自然加前缀避免重名太单调
      const displayName =
        isFlagshipHardware || nIdx < 3
          ? tpl.name
          : i === 0
          ? `${node.shortName.slice(0, 4)}·${tpl.name}`
          : tpl.name;

      merchants.push({
        id,
        boothId: `${String.fromCharCode(65 + (nIdx % 26))}${String(i + 1).padStart(2, "0")}`,
        nodeId: node.id,
        node: node.name,
        nodeShort: node.shortName,
        province: node.province,
        city: node.city,
        address: buildConcreteAddress(node, i),
        contactPhone: buildDemoPhone(node.id, i),
        name: displayName,
        category: tpl.cat,
        lat,
        lng,
        heat,
        daysAgo,
        ownerName,
        ownerSub: "",
        did: isFlagshipHardware ? "@bangbang.xjdao.net" : `@${id}.xjdao.net`,
        story: `隶属「${node.name}」乡建节点的在地风物商户，坚持生态种植与手作共创，欢迎用 🌾 支持并结识主理人。`,
        aiPitch: `位于${node.province}${node.city}的特色风物商户，主打${tpl.goods[0][0]}，支持下单直寄或点亮喜欢支持节点共创。`,
        thumb: tpl.thumb,
        photo: tpl.photo,
        goods: tpl.goods.map(([gName, spec, price], gi) => ({
          id: `${id}-g${gi + 1}`,
          name: gName,
          spec,
          price,
        })),
        _paymentKey: "",
        _pointId: "",
      });
    }
  });

  // 永久固化小蘑菇硬件桥接绑定的演示体验摊（防止 Redis 清理或重置导致硬件推送 404）
  merchants.push({
    id: "stall-mx2l7wiz-9fn",
    boothId: "M302",
    nodeId: "3mtluovtv2er5",
    node: "云南云丰耕乡生态农业农民专业合作社",
    nodeShort: "云南云丰耕乡",
    province: "云南省",
    city: "大理",
    address: "云南省大理白族自治州大理市",
    contactPhone: "138-8721-9056",
    name: "乡集·回响体验摊",
    category: "手作器物",
    lat: 25.680243,
    lng: 100.300122,
    heat: 18,
    daysAgo: 0,
    ownerName: "angie",
    ownerSub: "xjdao:3n3iio45fwy7h",
    did: "@angie.web5.xjdao.net",
    story:
      "乡集·回响，是连接线下市集与线上社区的小蘑菇。欢迎来到摊位体验：将手掌靠近感应区，看看小蘑菇怎样回应，也聊聊你希望在赶集中获得什么帮助。现场互动只记录热闹，不代表评分；线上支持则带来另一份回应。",
    aiPitch:
      "小蘑菇「乡集·回响」硬件联动体验摊，位于大理「云南云丰耕乡」节点，支持线上点赞触发硬件语音与灯光回响。",
    thumb: "/art/real-pottery-stall.jpg",
    photo: "/art/real-pottery-stall.jpg",
    goods: [
      {
        id: "stall-mx2l7wiz-9fn-g1",
        name: "乡集·回响体验摊主打风物",
        spec: "产地精选 1 份",
        price: 5,
      },
    ],
    _paymentKey: "",
    _pointId: "",
  });

  return merchants;
}

export const SEEDED_MERCHANTS = generateSeededMerchants();
