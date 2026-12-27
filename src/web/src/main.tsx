import { bootApp } from "./app-boot";
import { config } from "virtual:biac-config";
import { router } from "./router.js";
import "./fonts.css";
import "./styles.css";

bootApp(config.sources, router);
