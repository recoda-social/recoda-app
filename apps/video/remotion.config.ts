import { Config } from "@remotion/cli/config";

// 暗い面の階調が潰れないよう、画質を上げて書き出す（既定の CRF は 18）。
Config.setVideoImageFormat("png");
Config.setCrf(14);
Config.setPixelFormat("yuv420p");
