window.__ModuleLoader__.load({
	id: "dsh-sound-notifications",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		// src/client/audio.ts
		let audioCtx = null;
		let masterGain = null;
		let currentVolume = 100;
		/** Clamp an arbitrary value to the schema's 0..100 range. */
		function clampVolume(v) {
			if (!Number.isFinite(v)) return 100;
			return Math.min(100, Math.max(0, Math.round(v)));
		}
		/** Perceptual-ish volume curve. */
		function volumeToGain(v) {
			return Math.pow(clampVolume(v) / 100, 1.5) * .9;
		}
		/**
		* Lazily create the AudioContext; resume it when suspended (autoplay policy).
		* Never throws: a browser without WebAudio simply plays no sound.
		* @returns whether a usable AudioContext exists.
		*/
		function ensureAudio() {
			try {
				if (!audioCtx) {
					const Ctor = window.AudioContext ?? window.webkitAudioContext;
					if (Ctor === void 0) return false;
					audioCtx = new Ctor();
					masterGain = audioCtx.createGain();
					masterGain.gain.value = volumeToGain(currentVolume);
					masterGain.connect(audioCtx.destination);
				}
				if (audioCtx.state === "suspended") Promise.resolve(audioCtx.resume()).catch(() => {});
				return true;
			} catch {
				return false;
			}
		}
		/**
		* Create/resume the context on the first user gesture, so sounds that arrive
		* later are not blocked by the browser's autoplay policy. The returned
		* disposer removes the gesture listeners (call it on plugin teardown).
		* @returns cleanup for the gesture listeners.
		*/
		function installAudioUnlock() {
			if (typeof window === "undefined" || typeof window.addEventListener !== "function") return () => {};
			const events = [
				"pointerdown",
				"keydown",
				"touchstart"
			];
			let installed = true;
			const remove = () => {
				if (!installed) return;
				installed = false;
				for (const event of events) window.removeEventListener(event, unlock, true);
			};
			const unlock = () => {
				if (ensureAudio()) remove();
			};
			for (const event of events) window.addEventListener(event, unlock, {
				capture: true,
				passive: true
			});
			return remove;
		}
		/** Update the master gain; takes effect for the next note even before first play. */
		function setVolume(volume) {
			if (!Number.isFinite(volume)) return;
			currentVolume = clampVolume(volume);
			if (masterGain) try {
				masterGain.gain.value = volumeToGain(currentVolume);
			} catch {}
		}
		/** Close the AudioContext on plugin teardown and forget it for a later re-apply. */
		function disposeAudio() {
			const ctx = audioCtx;
			audioCtx = null;
			masterGain = null;
			if (ctx !== null) try {
				Promise.resolve(ctx.close()).catch(() => {});
			} catch {}
		}
		/** One oscillator note: exponential decay envelope, optional pitch glide and vibrato. */
		function note(opts) {
			const ctx = audioCtx;
			const master = masterGain;
			if (!ctx || !master) return;
			const t0 = ctx.currentTime + (opts.at ?? 0);
			const dur = opts.dur;
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = opts.type ?? "sine";
			osc.frequency.setValueAtTime(opts.freq, t0);
			if (opts.glideTo) osc.frequency.exponentialRampToValueAtTime(opts.glideTo, t0 + dur);
			const peak = typeof opts.gain === "number" ? opts.gain : .3;
			gain.gain.setValueAtTime(1e-4, t0);
			gain.gain.exponentialRampToValueAtTime(peak, t0 + (opts.attack ?? .008));
			gain.gain.exponentialRampToValueAtTime(1e-4, t0 + dur);
			osc.connect(gain);
			gain.connect(master);
			let lfo;
			let lfoGain;
			if (opts.vibrato) {
				lfo = ctx.createOscillator();
				lfoGain = ctx.createGain();
				lfo.frequency.value = opts.vibrato.rate;
				lfoGain.gain.value = opts.vibrato.depth;
				lfo.connect(lfoGain);
				lfoGain.connect(osc.frequency);
				lfo.start(t0);
				lfo.stop(t0 + dur + .05);
			}
			osc.onended = () => {
				try {
					osc.disconnect();
					gain.disconnect();
					lfo?.disconnect();
					lfoGain?.disconnect();
				} catch {}
			};
			osc.start(t0);
			osc.stop(t0 + dur + .05);
		}
		const PLAYERS = {
			"soft-ping": () => {
				note({
					freq: 880,
					dur: .4,
					gain: .3
				});
			},
			"blip": () => {
				note({
					freq: 520,
					glideTo: 390,
					dur: .09,
					type: "triangle",
					gain: .4
				});
			},
			"tick": () => {
				note({
					freq: 1900,
					dur: .035,
					gain: .12
				});
			},
			"pulse": () => {
				note({
					freq: 660,
					dur: .08,
					gain: .3
				});
				note({
					freq: 660,
					at: .12,
					dur: .09,
					gain: .3
				});
			},
			"bubble-pop": () => {
				note({
					freq: 420,
					glideTo: 1050,
					dur: .07,
					gain: .5
				});
				note({
					freq: 1600,
					at: .06,
					dur: .03,
					gain: .18
				});
			},
			"double-pop": () => {
				note({
					freq: 420,
					glideTo: 1050,
					dur: .07,
					gain: .5
				});
				note({
					freq: 1600,
					at: .06,
					dur: .03,
					gain: .18
				});
				note({
					freq: 420,
					at: .11,
					glideTo: 1050,
					dur: .07,
					gain: .5
				});
				note({
					freq: 1600,
					at: .17,
					dur: .03,
					gain: .18
				});
			},
			"plop": () => {
				note({
					freq: 430,
					glideTo: 160,
					dur: .12,
					gain: .5
				});
			},
			"bloop": () => {
				note({
					freq: 290,
					glideTo: 540,
					dur: .16,
					type: "triangle",
					gain: .45
				});
			},
			"wobble": () => {
				note({
					freq: 440,
					dur: .3,
					gain: .32,
					vibrato: {
						rate: 14,
						depth: 38
					}
				});
			},
			"chime": () => {
				note({
					freq: 659.25,
					dur: .5,
					gain: .3
				});
				note({
					freq: 880,
					at: .12,
					dur: .6,
					gain: .32
				});
			},
			"bell": () => {
				note({
					freq: 784,
					dur: .8,
					gain: .28
				});
				note({
					freq: 1568,
					dur: .5,
					gain: .1
				});
				note({
					freq: 2352,
					dur: .3,
					gain: .05
				});
			},
			"crystal": () => {
				note({
					freq: 1568,
					dur: .35,
					gain: .24
				});
				note({
					freq: 3136,
					dur: .2,
					gain: .06
				});
			},
			"music-box": () => {
				note({
					freq: 1046.5,
					dur: .3,
					gain: .26
				});
				note({
					freq: 1318.5,
					at: .13,
					dur: .3,
					gain: .26
				});
				note({
					freq: 1568,
					at: .26,
					dur: .4,
					gain: .26
				});
			},
			"wind-chime": () => {
				note({
					freq: 1318.5,
					dur: .4,
					gain: .16
				});
				note({
					freq: 1760,
					at: .09,
					dur: .4,
					gain: .16
				});
				note({
					freq: 2093,
					at: .18,
					dur: .4,
					gain: .16
				});
				note({
					freq: 2637,
					at: .27,
					dur: .45,
					gain: .16
				});
			},
			"rise": () => {
				note({
					freq: 300,
					glideTo: 1200,
					dur: .25,
					gain: .3
				});
			},
			"complete": () => {
				note({
					freq: 523.25,
					dur: .35,
					gain: .3
				});
				note({
					freq: 659.25,
					at: .09,
					dur: .35,
					gain: .3
				});
				note({
					freq: 784,
					at: .18,
					dur: .45,
					gain: .3
				});
			},
			"climb": () => {
				note({
					freq: 523.25,
					dur: .25,
					gain: .26
				});
				note({
					freq: 587.33,
					at: .07,
					dur: .25,
					gain: .26
				});
				note({
					freq: 659.25,
					at: .14,
					dur: .25,
					gain: .26
				});
				note({
					freq: 784,
					at: .21,
					dur: .3,
					gain: .26
				});
			},
			"sparkle": () => {
				note({
					freq: 1568,
					dur: .2,
					gain: .14
				});
				note({
					freq: 2093,
					at: .06,
					dur: .2,
					gain: .14
				});
				note({
					freq: 2637,
					at: .12,
					dur: .25,
					gain: .14
				});
			},
			"alert": () => {
				note({
					freq: 880,
					dur: .12,
					type: "square",
					gain: .1
				});
				note({
					freq: 659.25,
					at: .16,
					dur: .18,
					type: "square",
					gain: .1
				});
			},
			"knock": () => {
				note({
					freq: 150,
					glideTo: 90,
					dur: .08,
					gain: .6
				});
				note({
					freq: 150,
					at: .18,
					glideTo: 90,
					dur: .09,
					gain: .6
				});
			}
		};
		/**
		* Play one of the 20 notification sounds by id; unknown ids are ignored
		* without throwing (own properties only — never inherited Object keys).
		* @returns whether a sound was started.
		*/
		function playSound(id) {
			if (!Object.hasOwn(PLAYERS, id)) return false;
			if (!ensureAudio()) return false;
			try {
				PLAYERS[id]();
				return true;
			} catch {
				return false;
			}
		}
		// src/client/controller.ts
		const ON_KEY = {
			question: "questionOn",
			approval: "approvalOn",
			task: "taskOn",
			job: "jobOn",
			subagent: "subagentOn",
			error: "errorOn"
		};
		const SOUND_KEY = {
			question: "questionSound",
			approval: "approvalSound",
			task: "taskSound",
			job: "jobSound",
			subagent: "subagentSound",
			error: "errorSound"
		};
		/** Job states before settlement; everything else is terminal. */
		function isLiveJob(status) {
			return status === "running" || status === "stopping";
		}
		/** Which sound a live→terminal job transition maps to. */
		function jobSettlementEvent(job) {
			if (job.status === "failed") return "error";
			if (job.status === "completed" && typeof job.exitCode === "number" && job.exitCode !== 0) return "error";
			return "job";
		}
		var NotificationsController = class {
			scope;
			sessions;
			pending;
			onEvent;
			/** Last seen pending-interaction key per main Session id (edge detection). */
			prevPending = /* @__PURE__ */ new Map();
			/** Last seen running bit per main Session id. */
			prevRunning = /* @__PURE__ */ new Map();
			/** Agent error observed at the end of the previous turn per main Session id. */
			prevErrorAtEnd = /* @__PURE__ */ new Map();
			/** Last seen running bit per eligible subagent Session id. */
			prevSubRunning = /* @__PURE__ */ new Map();
			/** Last seen job status per watched main Session id, then job id. */
			prevJobs = /* @__PURE__ */ new Map();
			/** Active `ctx.jobs.watchRows` releases, one per main Session id. */
			jobWatchers = /* @__PURE__ */ new Map();
			/** Job id → terminal status already announced (dedupes unowned jobs seen by several Sessions). */
			announcedJobs = /* @__PURE__ */ new Map();
			/** Sessions currently shown in the main view; only they fire sounds. */
			main = /* @__PURE__ */ new Set();
			/** Latest list snapshot, used when a Session enters the main view. */
			lastList;
			/** Last applied volume (avoids redundant gain writes). */
			appliedVolume = NaN;
			status;
			jobs;
			offJobsState;
			constructor(scope, sessions, pending, onEvent) {
				this.scope = scope;
				this.sessions = sessions;
				this.pending = pending;
				this.onEvent = onEvent;
			}
			/**
			* Attach to the core Session sources; plays an edge sound only for Sessions
			* the main view shows.
			* @returns the disposer that drops every subscription.
			*/
			start() {
				const onList = () => this.observeList(this.sessions.list.getSnapshot());
				const onPending = () => this.observePending(this.pending.getSnapshot());
				const offList = this.sessions.list.subscribe(onList);
				const offPending = this.pending.subscribe(onPending);
				onList();
				onPending();
				return () => {
					offList();
					offPending();
					this.stopAllJobWatchers();
					this.offJobsState?.();
					this.offJobsState = void 0;
					this.prevPending.clear();
					this.prevRunning.clear();
					this.prevErrorAtEnd.clear();
					this.prevSubRunning.clear();
					this.prevJobs.clear();
					this.announcedJobs.clear();
					this.main.clear();
					this.lastList = void 0;
					this.appliedVolume = NaN;
				};
			}
			/**
			* Attach the optional status table (`uiSession:sessionStatus`).
			* @returns the disposer detaching this exact source.
			*/
			attachStatus(status) {
				this.status = status;
				return () => {
					if (this.status === status) this.status = void 0;
				};
			}
			/**
			* Attach the optional background-job service (`ctx.jobs`): its state stream
			* and one `watchRows` reference per main Session.
			* @returns the disposer releasing the stream, watchers, and job state.
			*/
			attachJobs(jobs) {
				this.jobs = jobs;
				this.offJobsState = jobs.state.subscribe(() => this.observeAllJobs());
				this.syncJobWatchers();
				this.observeAllJobs();
				return () => {
					if (this.jobs !== jobs) return;
					this.offJobsState?.();
					this.offJobsState = void 0;
					this.jobs = void 0;
					this.stopAllJobWatchers();
					this.prevJobs.clear();
					this.announcedJobs.clear();
				};
			}
			/** Feed one list snapshot: main-view membership, turn ends, subagents and jobs. */
			observeList(list) {
				this.lastList = list;
				const byId = list.byId;
				const nextMain = /* @__PURE__ */ new Set();
				for (const id of Object.keys(byId)) {
					const summary = byId[id];
					if (summary !== void 0 && (summary.retainedBy?.mainView ?? 0) > 0) nextMain.add(id);
				}
				for (const id of [...this.main]) if (!nextMain.has(id)) this.leaveMain(id);
				for (const id of nextMain) if (!this.main.has(id)) this.enterMain(id, list);
				for (const id of nextMain) {
					const summary = byId[id];
					if (summary === void 0) continue;
					const running = summary.running === true;
					if ((this.prevRunning.get(id) ?? false) && !running) this.play(this.turnEndEvent(id), id);
					this.prevRunning.set(id, running);
				}
				this.observeSubagents(list);
				this.syncJobWatchers();
				this.observeAllJobs();
			}
			/**
			* Classify a finished turn.
			*
			* `prevErrorAtEnd` holds the agent error seen at the PREVIOUS turn end and is
			* never overwritten while a turn is running (an error that becomes visible
			* before the running bit flips can therefore no longer swallow itself). A
			* repeated failure with the same message is recognised through the status
			* table's Host-confirmed `completionFailed` fact.
			*/
			turnEndEvent(id) {
				const statusFailed = this.status?.getSnapshot().get(id)?.completionFailed === true;
				const { known, error } = this.readAgentError(id);
				const previous = this.prevErrorAtEnd.get(id) ?? null;
				let failed;
				if (known) {
					failed = error !== null && (error !== previous || statusFailed);
					this.prevErrorAtEnd.set(id, error);
				} else failed = statusFailed;
				return failed ? "error" : "task";
			}
			/** Read `lastAgentError` from the open Session binding, when one exists. */
			readAgentError(id) {
				try {
					const binding = this.sessions.binding(id);
					if (binding === void 0) return {
						known: false,
						error: null
					};
					return {
						known: true,
						error: binding.session.getSnapshot().lastAgentError ?? null
					};
				} catch {
					return {
						known: false,
						error: null
					};
				}
			}
			/** Feed the pending-interaction map; plays question/approval edges it contains. */
			observePending(snapshot) {
				for (const id of [...this.main]) {
					const interaction = snapshot.get(id);
					const now = interaction?.key;
					if (!this.prevPending.has(id)) {
						this.prevPending.set(id, now);
						continue;
					}
					if (this.prevPending.get(id) === now) continue;
					this.prevPending.set(id, now);
					if (now === void 0 || interaction === void 0) continue;
					this.play(interaction.kind === "approval" ? "approval" : "question", id);
				}
			}
			/** Play one event's sound when the master toggle and the row toggle both allow it. */
			play(event, sessionId) {
				const snap = this.scope.getSnapshot();
				if (snap.status !== "ready" || snap.value === void 0) return;
				const s = snap.value;
				if (!s.master || !s[ON_KEY[event]]) return;
				if (s.volume !== this.appliedVolume) {
					this.appliedVolume = s.volume;
					setVolume(s.volume);
				}
				playSound(String(s[SOUND_KEY[event]]));
				try {
					this.onEvent?.(event, this.sessionTitleOf(sessionId));
				} catch {}
			}
			/** Human-readable Session title for native notification copy, when known. */
			sessionTitleOf(sessionId) {
				if (sessionId === void 0) return void 0;
				const summary = this.lastList?.byId[sessionId];
				if (summary === void 0) return void 0;
				return summary.title ?? summary.displayTitle;
			}
			/**
			* Subagent completion edges. Only subagents of a main-view Session are
			* tracked; entries for children that finish while their parent is hidden,
			* or that leave the catalog, are dropped instead of replayed later.
			*/
			observeSubagents(list) {
				const present = /* @__PURE__ */ new Map();
				for (const [rawId, summary] of Object.entries(list.byId)) {
					if (summary === void 0 || summary.origin !== "subagent") continue;
					const parent = summary.parentId;
					if (parent === void 0 || !this.main.has(parent)) continue;
					present.set(rawId, summary.running === true);
				}
				for (const id of [...this.prevSubRunning.keys()]) if (!present.has(id)) this.prevSubRunning.delete(id);
				for (const [id, running] of present) {
					const was = this.prevSubRunning.get(id);
					if (was === void 0) {
						this.prevSubRunning.set(id, running);
						continue;
					}
					if (was && !running) this.play("subagent", id);
					this.prevSubRunning.set(id, running);
				}
			}
			/** Keep one job roster watcher per main Session, releasing the rest. */
			syncJobWatchers() {
				const jobs = this.jobs;
				if (jobs === void 0) return;
				for (const [id, stop] of [...this.jobWatchers]) {
					if (this.main.has(id)) continue;
					this.jobWatchers.delete(id);
					this.prevJobs.delete(id);
					try {
						stop();
					} catch {}
				}
				for (const id of this.main) {
					if (this.jobWatchers.has(id)) continue;
					try {
						const stop = jobs.watchRows(id);
						this.jobWatchers.set(id, stop);
						this.prevJobs.delete(id);
					} catch {}
				}
			}
			stopAllJobWatchers() {
				for (const stop of this.jobWatchers.values()) try {
					stop();
				} catch {}
				this.jobWatchers.clear();
			}
			/** Diff the rosters of every watched main Session. */
			observeAllJobs() {
				if (this.jobs === void 0) return;
				let snap;
				try {
					snap = this.jobs.state.getSnapshot();
				} catch {
					return;
				}
				const rows = snap.rows ?? {};
				const presentJobs = /* @__PURE__ */ new Set();
				for (const id of this.main) {
					if (!this.jobWatchers.has(id)) continue;
					const jobs = rows[String(id)] ?? [];
					this.observeJobs(id, jobs, presentJobs);
				}
				for (const jobId of [...this.announcedJobs.keys()]) if (!presentJobs.has(jobId)) this.announcedJobs.delete(jobId);
			}
			/** Diff one Session's job roster by id and play on live→terminal transitions. */
			observeJobs(sessionId, jobs, presentJobs) {
				const previous = this.prevJobs.get(sessionId) ?? /* @__PURE__ */ new Map();
				const now = /* @__PURE__ */ new Map();
				for (const job of jobs) {
					const id = String(job.id);
					const status = String(job.status);
					presentJobs.add(id);
					now.set(id, status);
					const before = previous.get(id);
					if (before === void 0 || before === status) continue;
					if (!isLiveJob(before) || isLiveJob(status)) continue;
					if (this.announcedJobs.get(id) === status) continue;
					this.announcedJobs.set(id, status);
					this.play(jobSettlementEvent(job), sessionId);
				}
				this.prevJobs.set(sessionId, now);
			}
			/** Adopt every live value for a newly shown Session so history never replays. */
			enterMain(id, list) {
				if (this.main.has(id)) return;
				this.main.add(id);
				const summary = list.byId[id];
				this.prevRunning.set(id, summary?.running === true);
				this.prevErrorAtEnd.set(id, this.readAgentError(id).error);
				this.prevPending.set(id, this.pending.getSnapshot().get(id)?.key);
				this.prevJobs.delete(id);
				for (const [rawId, child] of Object.entries(list.byId)) if (child?.origin === "subagent" && child.parentId === id) this.prevSubRunning.set(rawId, child.running === true);
			}
			/** Drop stale edges when a Session leaves the main view. */
			leaveMain(id) {
				if (!this.main.delete(id)) return;
				this.prevPending.delete(id);
				this.prevRunning.delete(id);
				this.prevErrorAtEnd.delete(id);
				this.prevJobs.delete(id);
				const byId = this.lastList?.byId;
				if (byId !== void 0) {
					for (const [rawId, child] of Object.entries(byId)) if (child?.origin === "subagent" && child.parentId === id) this.prevSubRunning.delete(rawId);
				}
			}
		};
		// src/client/locales.ts
		/**
		* Notifications card dictionaries (zh + en baselines, plus ru).
		* The English dictionary defines the key set; all dictionaries must stay in
		* balance (the locale registry enforces it at registration).
		*/
		const EN = {
			title: "Sound notifications",
			description: "Play a sound when the agent needs you or finishes work.",
			master: "Enable notifications",
			volume: "Master volume",
			preview: "Preview sound",
			sound: "Sound",
			saving: "Saving…",
			saveFailed: "Could not save. The change was reverted.",
			trayTooltip: "DeepSeek Harness — sound notifications",
			unreadTooltip: "DeepSeek Harness — unread chats: {n}",
			countSubagents: "Count subagent chats",
			"countSubagents.desc": "Include subagent chats in the unread badge count.",
			"question.name": "Question asked",
			"question.desc": "The agent asks a question that blocks the session.",
			"approval.name": "Approval requested",
			"approval.desc": "A tool call is waiting for your approval.",
			"task.name": "Task complete",
			"task.desc": "The current turn finished successfully.",
			"job.name": "Background job finished",
			"job.desc": "A background job completed or was stopped.",
			"subagent.name": "Subagent finished",
			"subagent.desc": "A subagent of the current session stopped running.",
			"error.name": "Error or failure",
			"error.desc": "The turn ended with an error, or a job failed."
		};
		/** Chinese dictionary: same key set, basic translation. */
		const ZH = {
			title: "声音通知",
			description: "当代理需要你或完成工作时播放提示音。",
			master: "启用通知",
			volume: "主音量",
			preview: "试听声音",
			sound: "声音",
			saving: "正在保存…",
			saveFailed: "保存失败，更改已恢复。",
			trayTooltip: "DeepSeek Harness — 声音通知",
			unreadTooltip: "DeepSeek Harness — 未读会话：{n}",
			countSubagents: "统计子代理会话",
			"countSubagents.desc": "将子代理会话计入未读徽标数量。",
			"question.name": "提出问题",
			"question.desc": "代理提出了一个阻塞会话的问题。",
			"approval.name": "请求批准",
			"approval.desc": "工具调用正在等待你的批准。",
			"task.name": "任务完成",
			"task.desc": "当前轮次成功结束。",
			"job.name": "后台作业结束",
			"job.desc": "后台作业完成或被停止。",
			"subagent.name": "子代理结束",
			"subagent.desc": "当前会话的子代理停止运行。",
			"error.name": "错误或失败",
			"error.desc": "轮次以错误结束，或作业失败。"
		};
		/** Russian dictionary: same key set. */
		const RU = {
			title: "Звуковые уведомления",
			description: "Воспроизводить звук, когда агенту нужно ваше внимание или он завершил работу.",
			master: "Включить уведомления",
			volume: "Общая громкость",
			preview: "Прослушать звук",
			sound: "Звук",
			saving: "Сохранение…",
			saveFailed: "Не удалось сохранить. Изменение отменено.",
			trayTooltip: "DeepSeek Harness — звуковые уведомления",
			unreadTooltip: "DeepSeek Harness — непрочитанных чатов: {n}",
			countSubagents: "Учитывать чаты субагентов",
			"countSubagents.desc": "Учитывать чаты субагентов при подсчёте непрочитанных в бейдже.",
			"question.name": "Задан вопрос",
			"question.desc": "Агент задал вопрос, блокирующий сессию.",
			"approval.name": "Запрошено подтверждение",
			"approval.desc": "Вызов инструмента ожидает вашего подтверждения.",
			"task.name": "Задача выполнена",
			"task.desc": "Текущий ход успешно завершён.",
			"job.name": "Фоновая задача завершена",
			"job.desc": "Фоновая задача выполнена или остановлена.",
			"subagent.name": "Субагент завершён",
			"subagent.desc": "Субагент текущей сессии перестал работать.",
			"error.name": "Ошибка или сбой",
			"error.desc": "Ход завершился с ошибкой или фоновая задача не выполнилась."
		};
		/** Spanish dictionary: same key set. */
		const ES = {
			title: "Notificaciones de sonido",
			description: "Reproduce un sonido cuando el agente necesita tu atención o termina su trabajo.",
			master: "Activar notificaciones",
			volume: "Volumen general",
			preview: "Escuchar sonido",
			sound: "Sonido",
			saving: "Guardando…",
			saveFailed: "No se pudo guardar. El cambio se revirtió.",
			trayTooltip: "DeepSeek Harness — notificaciones de sonido",
			unreadTooltip: "DeepSeek Harness — chats sin leer: {n}",
			countSubagents: "Contar chats de subagentes",
			"countSubagents.desc": "Incluir los chats de subagentes en el contador de chats sin leer.",
			"question.name": "Se hizo una pregunta",
			"question.desc": "El agente hace una pregunta que bloquea la sesión.",
			"approval.name": "Aprobación solicitada",
			"approval.desc": "Una llamada a herramienta espera tu aprobación.",
			"task.name": "Tarea completada",
			"task.desc": "El turno actual finalizó correctamente.",
			"job.name": "Trabajo en segundo plano terminado",
			"job.desc": "Un trabajo en segundo plano se completó o se detuvo.",
			"subagent.name": "Subagente terminado",
			"subagent.desc": "Un subagente de la sesión actual dejó de ejecutarse.",
			"error.name": "Error o fallo",
			"error.desc": "El turno terminó con un error o un trabajo falló."
		};
		/** English dictionary (typed to the key set). */
		const EN_DICT = { ...EN };
		// src/client/desktop.ts
		/** Host route registered by the Windows desktop bridge. */
		const ENDPOINT = "/dsh-sound-notifications/notify";
		const EVENT_KEYS = {
			question: {
				name: "question.name",
				desc: "question.desc"
			},
			approval: {
				name: "approval.name",
				desc: "approval.desc"
			},
			task: {
				name: "task.name",
				desc: "task.desc"
			},
			job: {
				name: "job.name",
				desc: "job.desc"
			},
			subagent: {
				name: "subagent.name",
				desc: "subagent.desc"
			},
			error: {
				name: "error.name",
				desc: "error.desc"
			}
		};
		function languageOf(localeId) {
			const id = String(localeId || "en").toLowerCase();
			if (id.startsWith("ru")) return "ru";
			if (id.startsWith("zh")) return "zh";
			return "en";
		}
		function dictionaryOf(localeId) {
			const language = languageOf(localeId);
			return language === "ru" ? RU : language === "zh" ? ZH : EN_DICT;
		}
		function format(template, count) {
			return template.replace("{n}", String(count));
		}
		/**
		* Create the reporter. When there is no browser origin/fetch (unit tests,
		* SSR, non-browser hosts), every method is a no-op.
		*/
		function createDesktopReporter(getActiveLocale) {
			if (!(typeof window !== "undefined" && typeof window.location !== "undefined" && typeof window.location.origin === "string" && typeof fetch === "function")) return {
				notify() {},
				setUnread() {},
				dispose() {}
			};
			let disposed = false;
			let unread = 0;
			let lastSentCount;
			let countTimer;
			const post = (payload) => {
				if (disposed) return;
				try {
					const result = fetch(ENDPOINT, {
						method: "POST",
						headers: { "content-type": "application/json" },
						credentials: "same-origin",
						keepalive: true,
						body: JSON.stringify(payload)
					});
					if (result !== void 0 && typeof result.catch === "function") result.catch(() => {});
				} catch {}
			};
			const sendCount = (count) => {
				lastSentCount = count;
				const dict = dictionaryOf(getActiveLocale());
				const tooltip = count > 0 ? format(dict.unreadTooltip, count) : dict.trayTooltip;
				post({
					kind: "count",
					unread: count,
					tooltip
				});
			};
			return {
				notify(event, sessionTitle) {
					if (disposed) return;
					const keys = EVENT_KEYS[event];
					const dict = dictionaryOf(getActiveLocale());
					const title = `DSH · ${dict[keys.name] ?? EN_DICT[keys.name]}`;
					let body = dict[keys.desc] ?? EN_DICT[keys.desc];
					const cleanSession = typeof sessionTitle === "string" ? sessionTitle.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim() : "";
					if (cleanSession !== "") body += ` — ${cleanSession}`;
					if (body.length > 200) body = `${body.slice(0, 197)}…`;
					post({
						kind: "toast",
						title,
						body
					});
				},
				setUnread(count) {
					if (disposed) return;
					const next = Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0;
					if (next === unread && lastSentCount === next) return;
					unread = next;
					if (countTimer !== void 0) return;
					countTimer = setTimeout(() => {
						countTimer = void 0;
						if (disposed) return;
						if (lastSentCount === unread) return;
						sendCount(unread);
					}, 120);
				},
				dispose() {
					disposed = true;
					if (countTimer !== void 0) {
						clearTimeout(countTimer);
						countTimer = void 0;
					}
				}
			};
		}
		// src/client/styles.ts
		/**
		* Notifications card stylesheet, scoped under the `dsh-notif-` prefix so no
		* selector collides with app chrome. Only theme tokens listed by the running
		* DSH Theme service are referenced (`--dsw-alias-*`); nothing here redefines
		* a token. A renamed token would degrade appearance, not break rendering.
		* Injected as a tagged <style> tag by the client entry and removed with it.
		*/
		const NOTIFICATIONS_CSS = `
/* Card chrome (mirrors the built-in plugin cards). */
.dsh-notif-card {
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2);
}

.dsh-notif-card-header {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* Name over description: the description is what tells two plugins apart. */
.dsh-notif-name { font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.dsh-notif-description { font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }

.dsh-notif-card-body { border-top: 1px solid var(--dsw-alias-border-l2); margin: 0 16px; padding-bottom: 8px; }

/* Controls below the master switch dim while it is off. */
.dsh-notif-controls.dimmed { opacity: 0.55; }
.dsh-notif-controls { border-top: 1px solid var(--dsw-alias-border-l2); }

.dsh-notif-field { display: flex; align-items: center; gap: 12px; padding: 12px 0; min-width: 0; }
.dsh-notif-option { display: flex; align-items: center; gap: 12px; padding: 12px 0; min-width: 0; border-top: 1px solid var(--dsw-alias-border-l2); }
.dsh-notif-field-label { font-size: 13px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dsh-notif-field input[type='range'] { flex: 1; max-width: 240px; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }
.dsh-notif-field input[type='range']:disabled { cursor: not-allowed; }
.dsh-notif-volume-value { font-size: 12px; color: var(--dsw-alias-label-secondary); width: 36px; text-align: right; }

/* Switch (pill toggle) built on DSH tokens. */
.dsh-notif-switch { position: relative; display: inline-block; flex: none; width: 36px; height: 20px; cursor: pointer; }
.dsh-notif-switch.disabled { cursor: not-allowed; }
.dsh-notif-switch input { position: absolute; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: inherit; }
.dsh-notif-track {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: var(--dsw-alias-border-l2);
  transition: background 0.16s;
  pointer-events: none;
}
.dsh-notif-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--dsw-alias-label-primary);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
  transition: transform 0.16s;
}
.dsh-notif-switch input:checked + .dsh-notif-track { background: var(--dsw-alias-brand-primary); }
.dsh-notif-switch input:checked + .dsh-notif-track .dsh-notif-thumb {
  transform: translateX(16px);
  /* brand-primary is near-white in the dark theme, so the knob flips to the
     base surface colour to stay visible; in light themes the inverse holds. */
  background: var(--dsw-alias-bg-base);
}
.dsh-notif-switch input:focus-visible + .dsh-notif-track { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }

.dsh-notif-row { display: flex; align-items: center; gap: 12px; padding: 12px 0; min-width: 0; }
.dsh-notif-field + .dsh-notif-row, .dsh-notif-row + .dsh-notif-row { border-top: 1px solid var(--dsw-alias-border-l2); }

.dsh-notif-row-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dsh-notif-row-name { font-size: 13px; font-weight: 500; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.dsh-notif-row-desc { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }

.dsh-notif-sound-select {
  flex: none;
  width: 170px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
}
.dsh-notif-sound-select:focus-visible { outline: none; border-color: var(--dsw-alias-brand-primary); }
.dsh-notif-sound-select:disabled { opacity: 0.45; cursor: not-allowed; }

.dsh-notif-test-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  transition: background 0.16s, color 0.16s;
}
.dsh-notif-test-btn:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); }
.dsh-notif-test-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-notif-test-btn:disabled { opacity: 0.45; cursor: not-allowed; }

/* Disabled (muted) row: dimmed text, non-interactive controls. */
.dsh-notif-row.off .dsh-notif-row-name, .dsh-notif-row.off .dsh-notif-row-desc { color: var(--dsw-alias-label-secondary); }

/* Card footer: version line and save feedback. */
.dsh-notif-tab-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 2px 0; flex-wrap: wrap; }
.dsh-notif-version { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.dsh-notif-save-status { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.dsh-notif-save-error { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
`;
		// src/client/tab-controller.ts
		/** The six notification events in tab row order. */
		const NOTIFICATION_EVENTS = [
			"question",
			"approval",
			"task",
			"job",
			"subagent",
			"error"
		];
		/** Routes tab writes to the settings scope and plays row test sounds. */
		var NotificationsTabController = class {
			scope;
			/**
			* Latest queued write per field. Duplicate commits of the same value (the
			* slider's pointerup followed by blur) share one request instead of sending
			* a second one; a different value is always queued in order.
			*/
			queued = /* @__PURE__ */ new Map();
			constructor(scope) {
				this.scope = scope;
			}
			/** Build the face the tab's slot registration injects. */
			inject() {
				return {
					controller: this,
					hooks: { notifications: this.scope }
				};
			}
			/**
			* Queue one field write. Never rejects and never throws into an event
			* handler: transport failures and Host refusals both resolve `false`, which
			* the card uses to revert its optimistic value and show an error.
			* @param field - settings field inside the `notifications` section.
			* @param value - the value the user selected.
			* @returns whether the Host accepted the write.
			*/
			setField(field, value) {
				const pending = this.queued.get(field);
				if (pending !== void 0 && Object.is(pending.value, value)) return pending.promise;
				const snapshot = this.scope.getSnapshot();
				if (pending === void 0 && snapshot.status === "ready" && snapshot.value !== void 0 && Object.is(snapshot.value[field], value)) return Promise.resolve(true);
				let request;
				try {
					request = this.scope.set(field, value).then((accepted) => accepted === true, () => false);
				} catch {
					request = Promise.resolve(false);
				}
				const entry = {
					value,
					promise: request
				};
				this.queued.set(field, entry);
				request.then(() => {
					if (this.queued.get(field) === entry) this.queued.delete(field);
				});
				return request;
			}
			/** Toggle the master switch (auto-save). */
			setMaster(enabled) {
				return this.setField("master", enabled);
			}
			/** Move the master volume slider (auto-save). */
			setVolumeSetting(volume) {
				return this.setField("volume", volume);
			}
			/** Toggle one event row (auto-save). */
			setEventEnabled(event, enabled) {
				return this.setField(`${event}On`, enabled);
			}
			/** Pick a row's sound (auto-save). */
			setEventSound(event, sound) {
				return this.setField(`${event}Sound`, sound);
			}
			/**
			* Play a row's test sound at the current master volume. The click that
			* reaches here is the user gesture that unlocks the AudioContext. A row or
			* master switch that is off stays silent, matching the disabled controls.
			*/
			playTest(event) {
				const snapshot = this.scope.getSnapshot();
				if (snapshot.status !== "ready" || snapshot.value === void 0) return;
				if (!snapshot.value.master || !snapshot.value[`${event}On`]) return;
				setVolume(snapshot.value.volume);
				playSound(String(snapshot.value[`${event}Sound`]));
			}
		};
		// src/sound-ids.ts
		/** The 20 notification sound ids (canonical order, shared by Host schema and client). */
		const SOUND_IDS = [
			"soft-ping",
			"blip",
			"tick",
			"pulse",
			"bubble-pop",
			"double-pop",
			"plop",
			"bloop",
			"wobble",
			"chime",
			"bell",
			"crystal",
			"music-box",
			"wind-chime",
			"rise",
			"complete",
			"climb",
			"sparkle",
			"alert",
			"knock"
		];
		// src/version.ts
		/** Single source of the version string shown at the bottom of the card. */
		const PLUGIN_VERSION = "0.4.1";
		// src/client/NotificationsCard.tsx
		/**
		* The notifications card on the bundle's configuration page of the sidebar
		* Plugins page. Same visual language as the built-in plugin cards: a header
		* naming the plugin over its controls, which stay visible.
		*
		* The card renders the settings-scope snapshot and overlays only the fields
		* the user is currently changing (a per-field draft). Every accepted write
		* folds back into the snapshot, so the snapshot remains the source of truth
		* and external changes appear without a reload. A refused or failed write
		* drops its draft, reverts the control, and shows an inline error.
		*/
		/** One event row descriptor (locale keys derived from the event id). */
		const ROWS = NOTIFICATION_EVENTS.map((id) => ({
			id,
			nameKey: `${id}.name`,
			descKey: `${id}.desc`
		}));
		/** Human label for a sound id ('bubble-pop' -> 'Bubble Pop'). */
		function soundLabel(id) {
			return id.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
		}
		/** The row's speaker icon. */
		function SpeakerIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				viewBox: "0 0 24 24",
				width: 16,
				height: 16,
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.75,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M11 5 6 9H3v6h3l5 4V5z" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M15.5 8.5a5 5 0 0 1 0 7" })]
			});
		}
		/** The pill switch (styled with DSH design tokens). */
		function Switch(props) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
				className: props.disabled === true ? "dsh-notif-switch disabled" : "dsh-notif-switch",
				title: props.label,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
					type: "checkbox",
					checked: props.checked,
					disabled: props.disabled,
					onChange: (event) => props.onChange(event.target.checked),
					"aria-label": props.label
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsh-notif-track",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "dsh-notif-thumb" })
				})]
			});
		}
		/**
		* Render the notifications card.
		* @param props - locale copy, runtime share, and the injected controller + scope hook.
		* @returns the card, or nothing until the settings section is ready and the page view asks for it.
		*/
		function NotificationsCard(props) {
			const { t, controller, view } = props;
			const snapshot = props.useNotifications((snap) => snap);
			const [draft, setDraft] = (0, react.useState)({});
			const [saveError, setSaveError] = (0, react.useState)(null);
			const tokens = (0, react.useRef)({});
			if (view !== "page") return null;
			const base = snapshot.status === "ready" ? snapshot.value : void 0;
			if (base === void 0) return null;
			const value = {
				...base,
				...draft
			};
			const saving = Object.keys(draft).length > 0;
			const controlsDisabled = !value.master;
			const bump = (field) => {
				const next = (tokens.current[field] ?? 0) + 1;
				tokens.current[field] = next;
				return next;
			};
			const settle = (field, token, ok) => {
				if (tokens.current[field] !== token) return;
				setDraft((prev) => {
					if (!(field in prev)) return prev;
					const next = { ...prev };
					delete next[field];
					return next;
				});
				if (!ok) setSaveError(field);
			};
			const stage = (field, val) => {
				bump(field);
				setSaveError(null);
				setDraft((prev) => ({
					...prev,
					[field]: val
				}));
			};
			const commit = (field, val) => {
				const token = bump(field);
				setSaveError(null);
				setDraft((prev) => ({
					...prev,
					[field]: val
				}));
				controller.setField(field, val).then((ok) => {
					settle(field, token, ok);
				});
			};
			const change = (field, val) => {
				commit(field, val);
			};
			const title = t("title");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsh-notif-card",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "dsh-notif-card-header",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "dsh-notif-name",
						children: title
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "dsh-notif-description",
						children: t("description")
					})]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "dsh-notif-card-body",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "dsh-notif-field",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
								checked: value.master,
								label: t("master"),
								onChange: (checked) => change("master", checked)
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsh-notif-field-label",
								children: t("master")
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "dsh-notif-option",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
								checked: value.countSubagents,
								label: t("countSubagents"),
								onChange: (checked) => change("countSubagents", checked)
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsh-notif-row-text",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "dsh-notif-row-name",
									children: t("countSubagents")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "dsh-notif-row-desc",
									children: t("countSubagents.desc")
								})]
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: controlsDisabled ? "dsh-notif-controls dimmed" : "dsh-notif-controls",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsh-notif-field",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsh-notif-field-label",
										children: t("volume")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										type: "range",
										min: 0,
										max: 100,
										step: 1,
										value: value.volume,
										disabled: controlsDisabled,
										onChange: (event) => stage("volume", Number(event.currentTarget.value)),
										onPointerUp: (event) => commit("volume", Number(event.currentTarget.value)),
										onBlur: (event) => commit("volume", Number(event.currentTarget.value)),
										onKeyUp: (event) => {
											if ([
												"ArrowLeft",
												"ArrowRight",
												"ArrowUp",
												"ArrowDown",
												"Home",
												"End",
												"PageUp",
												"PageDown"
											].includes(event.key)) commit("volume", Number(event.currentTarget.value));
										},
										"aria-label": t("volume")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "dsh-notif-volume-value",
										children: [value.volume, "%"]
									})
								]
							}), ROWS.map((row) => {
								const onField = `${row.id}On`;
								const soundField = `${row.id}Sound`;
								const on = value[onField];
								const rowDisabled = controlsDisabled || !on;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: on ? "dsh-notif-row" : "dsh-notif-row off",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
											checked: on,
											disabled: controlsDisabled,
											label: t(row.nameKey),
											onChange: (checked) => change(onField, checked)
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: "dsh-notif-row-text",
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: "dsh-notif-row-name",
												children: t(row.nameKey)
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: "dsh-notif-row-desc",
												children: t(row.descKey)
											})]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
											className: "dsh-notif-sound-select",
											value: value[soundField],
											disabled: rowDisabled,
											onChange: (event) => {
												const sound = event.currentTarget.value;
												change(soundField, sound);
											},
											"aria-label": `${t(row.nameKey)} — ${t("sound")}`,
											children: SOUND_IDS.map((id) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: id,
												children: soundLabel(id)
											}, id))
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: "dsh-notif-test-btn",
											onClick: () => controller.playTest(row.id),
											title: t("preview"),
											"aria-label": `${t("preview")}: ${t(row.nameKey)}`,
											disabled: rowDisabled,
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SpeakerIcon, {})
										})
									]
								}, row.id);
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "dsh-notif-tab-footer",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "dsh-notif-version",
								children: ["DSH Notifications v", PLUGIN_VERSION]
							}), saveError !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsh-notif-save-error",
								role: "alert",
								children: t("saveFailed")
							}) : saving ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsh-notif-save-status",
								role: "status",
								children: t("saving")
							}) : null]
						})
					]
				})]
			});
		}
		// src/client/index.ts
		/** The settings namespace (the cordis entry id of the Host row). */
		const NS = "notifications";
		/** Locale namespace for the card copy (dot form, per locale convention). */
		const LOCALE_NS = "dsh.notifications";
		/** The bundle's package name: stylesheet tag owner and plugins.bundle.config key. */
		const PACKAGE_ID = "dsh-sound-notifications";
		/**
		* Required services (cordis fiber inject). Only services that every Web
		* profile carrying a configuration form has are required; the status table
		* (`uiSession:sessionStatus`) and the job service (`jobs`) are attached
		* optionally below so the plugin still loads — and still plays pending and
		* completion sounds — when a deployment omits one of them.
		*/
		const inject = [
			"slots",
			"locale",
			"sessions",
			"configForms",
			"uiSession"
		];
		/**
		* Mount the notification engine and the settings tab.
		* @param ctx - the browser plugin context.
		*/
		function apply(ctx) {
			const scope = ctx.configForms.get(NS);
			const reporter = createDesktopReporter(() => ctx.locale.getSnapshot().active);
			const controller = new NotificationsController(scope, ctx.sessions, ctx.uiSession.pendingInteractions, (event, sessionTitle) => reporter.notify(event, sessionTitle));
			ctx.effect(() => controller.start(), "dsh-notifications: session observation");
			ctx.effect(() => () => reporter.dispose(), "dsh-notifications: desktop reporter");
			ctx.inject(["uiSession", "uiSession:sessionStatus"], (statusCtx) => {
				statusCtx.effect(() => {
					const status = statusCtx.uiSession.sessionStatus;
					const detachStatus = controller.attachStatus(status);
					const syncUnread = () => {
						const snap = scope.getSnapshot();
						const includeSubagents = snap.status === "ready" && snap.value?.countSubagents === true;
						const byId = ctx.sessions.list.getSnapshot().byId;
						let count = 0;
						for (const [id, entry] of status.getSnapshot()) {
							if (!includeSubagents && byId[id]?.origin === "subagent") continue;
							if (entry.completionUnread === true || entry.pendingInteraction !== void 0) count += 1;
						}
						reporter.setUnread(count);
					};
					const offStatus = status.subscribe(syncUnread);
					const offList = ctx.sessions.list.subscribe(syncUnread);
					const offScope = scope.subscribe(syncUnread);
					syncUnread();
					return () => {
						offStatus();
						offList();
						offScope();
						detachStatus();
						reporter.setUnread(0);
					};
				}, "dsh-notifications: status outcome source");
			});
			ctx.inject(["jobs"], (jobsCtx) => {
				jobsCtx.effect(() => controller.attachJobs(jobsCtx.jobs), "dsh-notifications: background jobs");
			});
			ctx.effect(() => {
				const releaseUnlock = installAudioUnlock();
				return () => {
					releaseUnlock();
					disposeAudio();
				};
			}, "dsh-notifications: audio lifecycle");
			ctx.effect(() => ctx.locale.register(LOCALE_NS, {
				en: EN_DICT,
				zh: ZH,
				ru: RU,
				es: ES
			}), "dsh-notifications: locale");
			ctx.effect(() => {
				if (typeof document === "undefined") return () => {};
				const tagId = `${PACKAGE_ID}/tab`;
				const selector = `style[data-plugin-css="${tagId}"]`;
				if (document.querySelector(selector) !== null) return () => {};
				const tag = document.createElement("style");
				tag.dataset.plugin = PACKAGE_ID;
				tag.dataset.pluginCss = tagId;
				tag.textContent = NOTIFICATIONS_CSS;
				document.head.appendChild(tag);
				return () => {
					tag.remove();
				};
			}, "dsh-notifications: styles");
			const cardController = new NotificationsTabController(scope);
			ctx.slots.inject("plugins.bundle.config", function* () {
				yield ctx.slots.register({
					name: "plugins.bundle.config",
					key: PACKAGE_ID,
					locale: LOCALE_NS,
					inject: () => cardController.inject()
				}, NotificationsCard);
			});
		}
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map