import type { ImageMetadata } from "astro";
import diao1 from "@/assets/cats/diao-1.jpg";
import diao2 from "@/assets/cats/diao-2.jpg";
import odoja1 from "@/assets/cats/odoja-1.jpg";
import odoja2 from "@/assets/cats/odoja-2.jpg";

export interface Cat {
  name: string;
  image1: ImageMetadata; // 默认显示
  image2: ImageMetadata; // hover 显示
}

export const cats: Cat[] = [
  { name: "雕猫", image1: diao1, image2: diao2 },
  { name: "哦多茄", image1: odoja1, image2: odoja2 },
];

export interface Photo {
  name: string;
  src: ImageMetadata;
}

// 相册用：铺开全部照片
export const photos: Photo[] = cats.flatMap((c) => [
  { name: c.name, src: c.image1 },
  { name: c.name, src: c.image2 },
]);
