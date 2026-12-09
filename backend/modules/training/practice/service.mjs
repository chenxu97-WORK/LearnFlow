import { fsrs } from "ts-fsrs";
import { methods as course } from "../course/service.mjs";
import { methods as questions } from "../questions/service.mjs";
import { methods as review } from "../review/service.mjs";
import { methods as reports } from "../reports/service.mjs";
import { methods as practice } from "./operations.mjs";
import { methods as archive } from "../archive/service.mjs";

export class Study {
  constructor(store) {
    this.store = store;
    this.scheduler = fsrs({
      enable_fuzz: false,
      request_retention: 0.9,
      enable_short_term: false,
    });
  }
}

Object.assign(Study.prototype, course, questions, review, reports, practice, archive);
