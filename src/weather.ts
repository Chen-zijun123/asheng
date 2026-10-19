import type { WeatherLocation, WeatherNow } from "./models";

const WEATHER_LABELS: Array<[number[], string]> = [
  [[0], "晴"],
  [[1, 2], "晴间多云"],
  [[3], "阴"],
  [[45, 48], "雾"],
  [[51, 53, 55, 56, 57], "毛毛雨"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "雨"],
  [[71, 73, 75, 77, 85, 86], "雪"],
  [[95, 96, 99], "雷雨"],
];

export function weatherCondition(code: number) {
  return WEATHER_LABELS.find(([codes]) => codes.includes(code))?.[1] ?? "天气变化中";
}

export async function searchWeatherLocation(query: string): Promise<WeatherLocation> {
  const name = query.trim();
  if (name.length < 2) throw new Error("请输入至少两个字的城市名称");
  const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=zh&format=json`);
  if (!response.ok) throw new Error("暂时无法搜索城市，请稍后再试");
  const data = await response.json() as { results?: Array<{ name: string; admin1?: string; country?: string; latitude: number; longitude: number }> };
  const result = data.results?.[0];
  if (!result) throw new Error("没有找到这个城市，请换一个名称");
  return {
    label: [result.name, result.admin1, result.country].filter((item, index, all) => item && all.indexOf(item) === index).join(" · "),
    latitude: result.latitude,
    longitude: result.longitude,
  };
}

export async function locateWeatherLocation(): Promise<WeatherLocation> {
  if (!("geolocation" in navigator)) throw new Error("当前系统不支持自动定位，请输入城市名称");
  const position = await new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 12_000, maximumAge: 30 * 60_000 });
  }).catch(() => { throw new Error("无法读取当前位置，请允许定位或手动输入城市"); });
  return {
    label: "当前位置",
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
  };
}

export async function fetchCurrentWeather(location: WeatherLocation): Promise<WeatherNow> {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code",
    timezone: "auto",
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!response.ok) throw new Error("实时天气暂时不可用");
  const data = await response.json() as { current?: { temperature_2m?: number; apparent_temperature?: number; relative_humidity_2m?: number; weather_code?: number } };
  const current = data.current;
  if (!current || typeof current.temperature_2m !== "number" || typeof current.weather_code !== "number") throw new Error("天气数据格式异常");
  return {
    label: location.label,
    condition: weatherCondition(current.weather_code),
    temperature: current.temperature_2m,
    apparentTemperature: current.apparent_temperature ?? current.temperature_2m,
    humidity: current.relative_humidity_2m ?? 0,
    weatherCode: current.weather_code,
    updatedAt: new Date().toISOString(),
  };
}
