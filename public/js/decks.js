// 内置中文主题卡包与本地自定义卡组管理

export const PUPPET_COLORS = [
  { name: "暖橘", hex: "#E8835C" },
  { name: "海蓝", hex: "#5B8FB9" },
  { name: "鼠尾草", hex: "#76A87D" },
  { name: "樱粉", hex: "#D6829E" },
  { name: "姜黄", hex: "#DDA84F" },
  { name: "芋紫", hex: "#8E7BBF" },
  { name: "陶红", hex: "#C86258" },
  { name: "雾青", hex: "#5CA6A6" },
];

const CARD_TINTS = [
  "#FBEAE2",
  "#E8F1FA",
  "#EAF5EC",
  "#F9EAF0",
  "#FBF3E0",
  "#EFEBF9",
  "#E7F4F4",
  "#F5EFE6",
];

function makeDeck(id, name, items) {
  return {
    id,
    name,
    builtin: true,
    cards: items.map(([label, emoji], i) => ({
      id: `${id}_${i}`,
      label,
      emoji,
      accent: CARD_TINTS[i % CARD_TINTS.length],
    })),
  };
}

export const BUILTIN_DECKS = [
  makeDeck("animals", "常见动物", [
    ["大熊猫", "🐼"],
    ["柴犬", "🐕"],
    ["橘猫", "🐈"],
    ["企鹅", "🐧"],
    ["长颈鹿", "🦒"],
    ["大象", "🐘"],
    ["章鱼", "🐙"],
    ["猫头鹰", "🦉"],
    ["火烈鸟", "🦩"],
    ["树懒", "🦥"],
    ["水豚", "🦫"],
    ["狐狸", "🦊"],
    ["鲸鱼", "🐳"],
    ["鳄鱼", "🐊"],
    ["变色龙", "🦎"],
    ["蜜蜂", "🐝"],
  ]),
  makeDeck("food", "中华美食", [
    ["火锅", "🍲"],
    ["小笼包", "🥟"],
    ["烤鸭", "🍗"],
    ["兰州拉面", "🍜"],
    ["螺蛳粉", "🥣"],
    ["煎饼果子", "🌯"],
    ["糖葫芦", "🍡"],
    ["臭豆腐", "🍢"],
    ["麻辣烫", "🌶️"],
    ["蛋炒饭", "🍛"],
    ["肉夹馍", "🥪"],
    ["珍珠奶茶", "🧋"],
    ["月饼", "🥮"],
    ["粽子", "🍙"],
    ["烤冷面", "🫓"],
    ["杨枝甘露", "🥭"],
  ]),
  makeDeck("jobs", "职业身份", [
    ["宇航员", "👩‍🚀"],
    ["消防员", "🧑‍🚒"],
    ["厨师", "👨‍🍳"],
    ["医生", "👩‍⚕️"],
    ["程序员", "🧑‍💻"],
    ["侦探", "🕵️"],
    ["魔术师", "🎩"],
    ["导演", "🎬"],
    ["飞行员", "👨‍✈️"],
    ["考古学家", "🏺"],
    ["调酒师", "🍸"],
    ["配音演员", "🎙️"],
    ["漫画家", "🎨"],
    ["赛车手", "🏎️"],
    ["驯兽师", "🦁"],
    ["咖啡师", "☕"],
  ]),
  makeDeck("items", "日常物品", [
    ["闹钟", "⏰"],
    ["雨伞", "☂️"],
    ["耳机", "🎧"],
    ["牙刷", "🪥"],
    ["吹风机", "💨"],
    ["充电宝", "🔋"],
    ["相机", "📷"],
    ["镜子", "🪞"],
    ["微波炉", "📦"],
    ["剪刀", "✂️"],
    ["钥匙", "🔑"],
    ["行李箱", "🧳"],
    ["台灯", "💡"],
    ["保温杯", "🥤"],
    ["扫地机", "🤖"],
    ["魔方", "🧊"],
  ]),
  makeDeck("stories", "经典角色", [
    ["孙悟空", "🐵"],
    ["哪吒", "🔥"],
    ["诸葛亮", "🪶"],
    ["福尔摩斯", "🔍"],
    ["哈利波特", "⚡"],
    ["皮卡丘", "⚡"],
    ["哆啦A梦", "🔔"],
    ["海绵宝宝", "🧽"],
    ["蜡笔小新", "🖍️"],
    ["柯南", "👓"],
    ["小红帽", "🧣"],
    ["白雪公主", "🍎"],
    ["钢铁侠", "🦾"],
    ["奥特曼", "✨"],
    ["熊猫阿宝", "🥋"],
    ["葫芦娃", "🌱"],
  ]),
];

const STORAGE_KEY = "stuck_on_me_custom_decks_v1";

export function loadCustomDecks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomDecks(decks) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(decks));
}

export function getAllDecks() {
  return [...BUILTIN_DECKS, ...loadCustomDecks()];
}

// 压缩上传图片为轻量 DataURL（约 20–50KB），便于房间内直接同步
export function compressImageFile(file, maxSide = 320, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("图片格式不支持"));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
