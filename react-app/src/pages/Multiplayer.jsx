import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { Link } from 'react-router-dom';
import RaceTrackArena, { SpeedometerGauge } from '../components/RaceTrackArena';
import { Trophy, Users, Timer, Target, Zap, RotateCcw, ArrowRight, Network, Copy, Play, UserPlus, FileText, Code, Shield, ChevronLeft, Ghost, Download, Flag } from 'lucide-react';
import { auth, db } from '../firebase';
import { addDoc, collection, doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { loadData, saveData } from '../utils/storageUtils';
import { useNavigate, useLocation } from 'react-router-dom';
import { recordKeyLatency, isTrackableKey } from '../utils/heatmapUtils';
import useToast from '../hooks/useToast';
import ToastContainer from '../components/ToastContainer';
import MobileBanner from '../components/MobileBanner';
import AuthModal from '../components/AuthModal';
import { playErrorSound, playSuccessSound } from '../utils/soundUtils';
import { checkAchievements, saveAchievements, buildStatsForAchievements } from '../utils/achievementUtils';
import { launchConfetti } from '../utils/confettiUtils';
import { syncCrucialData, syncToLeaderboard } from '../utils/firebaseUtils';
import { sanitizeName } from '../utils/sanitizeUtils';


const SOCKET_SERVER = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001';

export default function Multiplayer() {
    const navigate = useNavigate();
    const location = useLocation();
    const handledChallengeRef = useRef(false);
    const { toasts, addToast, removeToast } = useToast();
    const [socket, setSocket] = useState(null);
    const [roomId, setRoomId] = useState('');
    const [joinInput, setJoinInput] = useState('');

    const [players, setPlayers] = useState([]);
    const [isHost, setIsHost] = useState(false);
    const [gameState, setGameState] = useState('lobby'); // 'lobby', 'countdown', 'racing', 'finished'

    const [playerName, setPlayerName] = useState('');
    const [tempName, setTempName] = useState('');
    const [winnerData, setWinnerData] = useState(null);
    const [isCreating, setIsCreating] = useState(false);
    const [showAuth, setShowAuth] = useState(false);

    // Typing Mechanics State
    const [text, setText] = useState('');
    const [userInput, setUserInput] = useState('');
    const [timeLeft, setTimeLeft] = useState(30);
    const [difficulty, setDifficulty] = useState('medium');
    const [category, setCategory] = useState('prose');
    const [mode, setMode] = useState('time');
    const [duration, setDuration] = useState(30);
    const [targetLines, setTargetLines] = useState(5);
    const [raceMode, setRaceMode] = useState('time');
    const [elapsedTime, setElapsedTime] = useState(0);
    const [countdown, setCountdown] = useState(3);
    const [isGhostCaptured, setIsGhostCaptured] = useState(false);
    const [isGlitching, setIsGlitching] = useState(false);
    const [errorMap, setErrorMap] = useState({});
    const [progress, setProgress] = useState(0);
    const [currentWpm, setCurrentWpm] = useState(0);
    const [championGhost, setChampionGhost] = useState(null);
    const [ghostIndex, setGhostIndex] = useState(0);
    const [graceEndTime, setGraceEndTime] = useState(null);

    const inputRef = useRef(null);
    const cursorRef = useRef(null);
    const timerRef = useRef(null);
    const countdownIntervalRef = useRef(null);
    const keystrokesRef = useRef([]);
    const isSubmittingRef = useRef(false);
    const hasRecordedResultRef = useRef(false);

    // Check localStorage for player name on mount
    useEffect(() => {
        const storedName = localStorage.getItem('playerName');
        if (storedName) {
            setPlayerName(storedName);
        }
    }, []);

    // Server-authoritative race start time — used for WPM and timer sync
    const startTimeRef = useRef(null);
    // Ref so socket listeners always get the latest playerName without stale closure
    const playerNameRef = useRef('');
    const userInputRef = useRef('');
    const roomIdRef = useRef('');
    const playersRef = useRef([]);
    const lastKeystrokeTimeRef = useRef(null);
    const raceDurationRef = useRef(30);
    const raceModeRef = useRef('time');
    const textRef = useRef('');

    // Keep playerNameRef in sync with state
    const progressRef = useRef(0);
    const currentWpmRef = useRef(0);

    useEffect(() => { playerNameRef.current = playerName; }, [playerName]);
    useEffect(() => { userInputRef.current = userInput; }, [userInput]);
    useEffect(() => { roomIdRef.current = roomId; }, [roomId]);
    useEffect(() => { playersRef.current = players; }, [players]);
    useEffect(() => { textRef.current = text; }, [text]);
    useEffect(() => { progressRef.current = progress; }, [progress]);
    useEffect(() => { currentWpmRef.current = currentWpm; }, [currentWpm]);

    // 1. Initialize Socket
    useEffect(() => {
        let newSocket;
        const connectSocket = async (user) => {
            try {
                const authPayload = {};
                if (user) {
                    const token = await user.getIdToken(true);
                    authPayload.token = token;
                } else {
                    const localName = localStorage.getItem('playerName') || 'Guest';
                    authPayload.playerName = localName;
                }
                newSocket = io(SOCKET_SERVER, {
                    auth: authPayload
                });
                setSocket(newSocket);
            } catch (err) {
                console.error("Socket authentication failed:", err);
            }
        };

        const unsubscribe = auth.onAuthStateChanged((user) => {
            if (newSocket) newSocket.disconnect();
            connectSocket(user);
        });

        return () => {
            unsubscribe();
            if (newSocket) newSocket.disconnect();
        };
    }, []);

    // Auto-join or auto-create room if redirected via challenge
    useEffect(() => {
        if (!socket || !playerName || handledChallengeRef.current) return;
        const stateRoomId = location.state?.roomId;
        const isChallengerHost = location.state?.isHost;
        if (!stateRoomId) return;

        handledChallengeRef.current = true;

        if (isChallengerHost) {
            socket.emit('createRoom', { playerName, roomId: stateRoomId }, (res) => {
                if (res.success) {
                    setRoomId(res.roomId);
                    setIsHost(true);
                    setPlayers(res.room.players);
                }
            });
        } else {
            socket.emit('joinRoom', {
                roomId: stateRoomId,
                user: { playerName }
            }, (res) => {
                if (res.success) {
                    setRoomId(res.room.id);
                    setIsHost(false);
                    setPlayers(res.room.players);
                } else {
                    alert(res.error);
                }
            });
        }
    }, [socket, playerName, location.state]);

    // 2. Socket Listeners
    useEffect(() => {
        if (!socket) return;

        // playerJoined
        socket.on('playerJoined', ({ player, room }) => {
            setPlayers(room.players);
        });

        // playerLeft
        socket.on('playerLeft', ({ playerId, newHost, room }) => {
            setPlayers(room.players);
            if (socket.id === newHost) setIsHost(true);
        });

        // progressUpdated
        socket.on('progressUpdated', ({ playerId, progressPercentage, wpm }) => {
            setPlayers(prev => prev.map(p => {
                if (p.id === playerId) {
                    return { ...p, progress: progressPercentage, wpm };
                }
                return p;
            }));
        });

        // raceStarted
        socket.on('raceStarted', ({ text, countdown: serverCountdown, championGhost, mode: incomingMode, duration: incomingDuration, targetLines: incomingTargetLines }) => {
            const effectiveMode = incomingMode === 'length' ? 'length' : 'time';
            const effectiveDuration = [30, 60, 120].includes(incomingDuration) ? incomingDuration : 30;

            setText(text);
            setChampionGhost(championGhost || null);
            setGameState('countdown');
            setUserInput('');
            setIsGhostCaptured(false);
            setIsGlitching(false);
            setRaceMode(effectiveMode);
            raceModeRef.current = effectiveMode;
            raceDurationRef.current = effectiveDuration;
            setTimeLeft(effectiveDuration);
            setElapsedTime(0);
            if (incomingMode) setMode(incomingMode);
            if (incomingDuration) setDuration(incomingDuration);
            if (incomingTargetLines) setTargetLines(incomingTargetLines);
            setProgress(0);
            setCurrentWpm(0);
            setGhostIndex(0);
            keystrokesRef.current = [];
            lastKeystrokeTimeRef.current = null;
            isSubmittingRef.current = false;
            hasRecordedResultRef.current = false;
            if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
            
            // Simple interval-based countdown to ensure sync
            setCountdown(3);
            countdownIntervalRef.current = setInterval(() => {
                setCountdown(prev => {
                    if (prev <= 1) {
                        clearInterval(countdownIntervalRef.current);
                        countdownIntervalRef.current = null;
                        setGameState('racing');
                        startTimeRef.current = Date.now();
                        // Focus input exactly when countdown hits 0
                        if (inputRef.current) {
                            inputRef.current.focus();
                        }
                        return 0;
                    }
                    return prev - 1;
                });
            }, 1000);
        });

        // raceOver
        socket.on('raceOver', (data) => {
            console.log('--- FRONTEND RECEIVED RACE OVER ---', data);
            if (timerRef.current) clearInterval(timerRef.current);
            if (countdownIntervalRef.current) {
                clearInterval(countdownIntervalRef.current);
                countdownIntervalRef.current = null;
            }
            setTimeLeft(0);
            // Handle Race Over immediately to avoid gray screen
            if (data && data.results) {
                setWinnerData(data);
                setGameState('finished');
            }
            setGraceEndTime(null);

            // Trigger Glitch Effect for Data Retrieval feel
            setIsGlitching(true);
            setTimeout(() => setIsGlitching(false), 1500);

            const ourResult = data.results?.find(p => p.id === socket?.id);
            if (ourResult) {
                playSuccessSound();
                const safeWpm = ourResult.wpm || 0;
                const safeAcc = ourResult.accuracy || 0;
                const recordedKeystrokes = [...keystrokesRef.current];

                if (!ourResult.keystrokes?.length && recordedKeystrokes.length > 0 && socket && roomIdRef.current) {
                    socket.emit('playerFinished', {
                        roomId: roomIdRef.current,
                        wpm: safeWpm,
                        accuracy: safeAcc,
                        keystrokes: recordedKeystrokes
                    });
                }

                if (!hasRecordedResultRef.current) {
                    hasRecordedResultRef.current = true;
                    try {
                        const existing = JSON.parse(localStorage.getItem('raceHistory') || '[]');
                        existing.push({ wpm: safeWpm, accuracy: safeAcc, date: Date.now(), stream: category, mode: 'multiplayer' });
                        localStorage.setItem('raceHistory', JSON.stringify(existing.slice(-50)));
                    } catch (e) { console.warn('localStorage write failed', e); }

                    void (async () => {
                        try {
                            if (auth.currentUser) {
                                await syncCrucialData(safeWpm, safeAcc);
                            } else {
                                await syncToLeaderboard(safeWpm, safeAcc);
                            }
                        } catch (e) {
                            console.warn('Score sync failed (raceOver):', e);
                        }
                    })();
                }

                try {
                    const stats = buildStatsForAchievements();
                    const newAchievements = checkAchievements(stats);
                    if (newAchievements.length > 0) {
                        saveAchievements(newAchievements);
                        newAchievements.forEach(a => {
                            addToast({ message: `${a.icon} ${a.title} — ${a.description}`, type: 'achievement' });
                        });

                        const hasLegendary = newAchievements.some(a => a.rarity === 'legendary');
                        const hasRare = newAchievements.some(a => a.rarity === 'rare');

                        if (hasLegendary) launchConfetti('legendary');
                        else if (hasRare) launchConfetti('rare');
                    }
                } catch (e) { console.warn('Achievement check failed:', e); }
            }

            // Update last local update for sync icon
            localStorage.setItem('lastLocalUpdate', Date.now().toString());
        });

        // gracePeriodStarted
        socket.on('gracePeriodStarted', ({ endTime }) => {
            setGraceEndTime(endTime);
            setGameState('grace_period');
        });

        // roomReset
        socket.on('roomReset', ({ room }) => {
            if (countdownIntervalRef.current) {
                clearInterval(countdownIntervalRef.current);
                countdownIntervalRef.current = null;
            }
            setPlayers(room.players);
            setGameState('lobby');
            setWinnerData(null);
            setUserInput('');
            setTimeLeft(duration);
            setElapsedTime(0);
            setRaceMode('time');
            raceModeRef.current = 'time';
            raceDurationRef.current = duration;
            setProgress(0);
            setCurrentWpm(0);
            setIsGhostCaptured(false);
            setGraceEndTime(null);
            isSubmittingRef.current = false;
            hasRecordedResultRef.current = false;
        });

        return () => {
            if (countdownIntervalRef.current) {
                clearInterval(countdownIntervalRef.current);
                countdownIntervalRef.current = null;
            }
            socket.off('playerJoined');
            socket.off('playerLeft');
            socket.off('progressUpdated');
            socket.off('raceStarted');
            socket.off('raceOver');
            socket.off('gracePeriodStarted');
            socket.off('roomReset');
        };
    }, [socket]);

    // Throttled Progress Update
    useEffect(() => {
        if ((gameState !== 'racing' && gameState !== 'grace_period') || !socket || !roomIdRef.current) return;

        const emitProgress = () => {
            socket.emit('updateProgress', {
                roomId: roomIdRef.current,
                progressPercentage: progressRef.current,
                wpm: currentWpmRef.current
            });
        };

        const interval = setInterval(emitProgress, 500); // 500ms throttle
        return () => clearInterval(interval);
    }, [socket, gameState]);

    // Ghost Cursor Animation Loop
    useEffect(() => {
        let animationFrame;
        if ((gameState === 'racing' || gameState === 'grace_period') && championGhost?.keystrokes?.length > 0) {
            const start = startTimeRef.current;
            const animate = () => {
                const elapsed = Date.now() - start;
                let index = 0;
                const strokes = championGhost.keystrokes;
                for (let i = 0; i < strokes.length; i++) {
                    if (strokes[i].time <= elapsed) {
                        index = i + 1;
                    } else {
                        break;
                    }
                }
                setGhostIndex(index);
                animationFrame = requestAnimationFrame(animate);
            };
            animationFrame = requestAnimationFrame(animate);
        } else {
            setGhostIndex(0);
        }
        return () => cancelAnimationFrame(animationFrame);
    }, [gameState, championGhost]);

    // Handle Race Timer — synced to server startTime so all clients tick identically
    useEffect(() => {
        if (gameState !== 'racing' && gameState !== 'grace_period') return;

        timerRef.current = setInterval(() => {
            if (!startTimeRef.current) return;
            const now = Date.now();
            const elapsed = Math.max(0, (now - startTimeRef.current) / 1000);

            if (raceModeRef.current === 'length') {
                // Length mode: track elapsed time counting upwards; stops immediately when winner finishes
                setElapsedTime(Math.floor(elapsed));
                return;
            }

            const raceText = textRef.current;
            const incomingDuration = raceDurationRef.current || 30;
            const remaining = Math.max(0, Math.round(incomingDuration - elapsed));
            setTimeLeft(remaining);

            if (remaining <= 0) {
                clearInterval(timerRef.current);
                if (isSubmittingRef.current) return;
                isSubmittingRef.current = true;

                const currentVal = userInputRef.current;
                const correct = currentVal.split('').filter((char, i) => char === raceText[i]).length;
                const elapsedSecs = Math.max(1, incomingDuration);
                const elapsedMins = elapsedSecs / 60;
                const finalWpm = Math.round((correct / 5) / elapsedMins) || 0;
                const finalAcc = currentVal.length > 0 ? Math.round((correct / currentVal.length) * 100) || 0 : 0;
                const recordedKeystrokes = [...keystrokesRef.current];

                if (socket && roomIdRef.current && currentVal.length > 0) {
                    socket.emit('playerFinished', {
                        roomId: roomIdRef.current,
                        wpm: finalWpm,
                        accuracy: finalAcc,
                        keystrokes: recordedKeystrokes
                    });
                }

                if (!hasRecordedResultRef.current) {
                    hasRecordedResultRef.current = true;
                    try {
                        const existing = JSON.parse(localStorage.getItem('raceHistory') || '[]');
                        existing.push({ wpm: finalWpm, accuracy: finalAcc, date: Date.now(), stream: category, mode: 'multiplayer' });
                        localStorage.setItem('raceHistory', JSON.stringify(existing.slice(-50)));
                    } catch (e) { console.warn('localStorage write failed', e); }

                    void (async () => {
                        try {
                            if (auth.currentUser) {
                                await syncCrucialData(finalWpm, finalAcc);
                            } else {
                                await syncToLeaderboard(finalWpm, finalAcc);
                            }
                        } catch (e) {
                            console.warn('Score sync failed (timer expiry):', e);
                        }
                    })();
                }

                const currentPlayers = playersRef.current;
                if (currentPlayers.length > 0) {
                    const sorted = [...currentPlayers].sort((a, b) => {
                        if (b.progress !== a.progress) return b.progress - a.progress;
                        return b.wpm - a.wpm;
                    });
                    const topPlayer = sorted[0];

                    setWinnerData(prev => prev || {
                        winnerName: topPlayer.name,
                        wpm: topPlayer.wpm,
                        accuracy: topPlayer.id === socket?.id ? finalAcc : (topPlayer.accuracy || 100),
                        winnerId: topPlayer.id
                    });
                } else {
                    setWinnerData(prev => prev || {
                        winnerName: 'Time limit reached!',
                        wpm: finalWpm,
                        accuracy: finalAcc,
                        winnerId: null
                    });
                }

                setGameState('finished');
            }
        }, 100);

        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [gameState, socket, category]);

    // Keep input focused during race
    useEffect(() => {
        if ((gameState === 'racing' || gameState === 'countdown') && inputRef.current) {
            inputRef.current.focus();
        }
    }, [gameState]);

    // Auto-scroll typing box to keep active cursor visible
    useEffect(() => {
        if (cursorRef.current && (gameState === 'racing' || gameState === 'grace_period')) {
            cursorRef.current.scrollIntoView({
                behavior: 'smooth',
                block: 'center'
            });
        }
    }, [userInput.length, gameState]);

    // 3. Actions
    const handleCreateRoom = () => {
        if (!playerName || isCreating) return;
        setIsCreating(true);
        socket.emit('createRoom', { playerName }, (res) => {
            setIsCreating(false);
            if (res.success) {
                setRoomId(res.roomId);
                setIsHost(true);
                setPlayers(res.room.players);
            }
        });
    };

    const handleJoinRoom = (e) => {
        e.preventDefault();
        if (!joinInput.trim() || !playerName) return;
        socket.emit('joinRoom', {
            roomId: joinInput.trim(),
            user: { playerName }
        }, (res) => {
            if (res.success) {
                setRoomId(res.room.id);
                setIsHost(false);
                setPlayers(res.room.players);
            } else {
                alert(res.error);
            }
        });
    };

    const handleStartRace = () => {
        if (isHost && roomIdRef.current) {
            socket.emit('startRace', { roomId: roomIdRef.current, difficulty, category, mode, duration, targetLines });
        }
    };

    const copyRoomCode = () => {
        navigator.clipboard.writeText(roomId);
    };

    const handlePlayAgain = () => {
        if (isHost && roomIdRef.current) {
            socket.emit('resetRoom', { roomId: roomIdRef.current });
        }
    };

    const handleExitLobby = () => {
        if (socket) {
            if (roomId) socket.emit('leaveRoom', { roomId });
            socket.disconnect();
        }
        navigate('/');
    };

    // 4. Typing Mechanics
    // Keep track of errors for weakKeys

    const processKeystroke = (val) => {
        if (gameState !== 'racing' && gameState !== 'grace_period') return;

        if (val.length <= text.length) {
            if (val.length > userInput.length) {
                const typedChar = val[val.length - 1];
                const expectedChar = text[val.length - 1];
                if (typedChar !== expectedChar && expectedChar !== ' ') {
                    playErrorSound();
                    const missedChar = expectedChar.toLowerCase();
                    setErrorMap(prev => ({ ...prev, [missedChar]: (prev[missedChar] || 0) + 1 }));
                }

                if (startTimeRef.current) {
                    const timeOffset = Date.now() - startTimeRef.current;
                    keystrokesRef.current.push({ char: typedChar, time: timeOffset });
                }

                // Heatmap Tracking Logic
                const isCorrect = typedChar === expectedChar;
                if (isCorrect && isTrackableKey(typedChar)) {
                    if (lastKeystrokeTimeRef.current !== null) {
                        const latencyMs = Date.now() - lastKeystrokeTimeRef.current;
                        recordKeyLatency(typedChar, latencyMs);
                    }
                }
                lastKeystrokeTimeRef.current = Date.now();
            }

            setUserInput(val);

            const now = Date.now();
            const elapsedMs = Math.max(1, now - startTimeRef.current);
            const elapsedMins = elapsedMs / 60000;

            const progressPercentage = Math.round((val.length / text.length) * 100);
            const correctChars = val.split('').filter((char, i) => char === text[i]).length;
            const calculatedWpm = Math.max(0, Math.round((correctChars / 5) / (elapsedMs / 60000)));

            setProgress(progressPercentage);
            setCurrentWpm(calculatedWpm);

            setPlayers(prev => prev.map(p => {
                if (p.id === socket?.id) {
                    return { ...p, progress: progressPercentage, wpm: calculatedWpm };
                }
                return p;
            }));

            if (val.length === text.length && text.length > 0) {
                const finalAccuracy = Math.round((correctChars / text.length) * 100) || 0;
                socket.emit('playerFinished', {
                    roomId: roomIdRef.current,
                    wpm: calculatedWpm,
                    accuracy: isNaN(finalAccuracy) ? 0 : finalAccuracy,
                    keystrokes: [...keystrokesRef.current]
                });
            }
        }
    };

    const handleInputChange = (e) => processKeystroke(e.target.value);

    const handleKeyDown = (e) => {
        if ((gameState === 'racing' || gameState === 'grace_period') && category === 'code') {
            if (e.key === 'Tab') {
                e.preventDefault();
                const nextChunk = text.slice(userInput.length);
                const indentMatch = nextChunk.match(/^ +/);
                const indent = indentMatch ? indentMatch[0] : "    ";
                processKeystroke(userInput + indent);
            } else if (e.key === 'Enter') {
                const expectedChar = text[userInput.length];
                if (expectedChar === '\n') {
                    e.preventDefault();
                    processKeystroke(userInput + '\n');
                }
            }
        }
    };

    // Save weakKeys on finish
    useEffect(() => {
        if (gameState === 'finished' && Object.keys(errorMap).length > 0) {
            const existing = JSON.parse(localStorage.getItem('weakKeys') || '{}');
            const merged = { ...existing };
            for (const [key, count] of Object.entries(errorMap)) {
                merged[key] = (merged[key] || 0) + count;
            }
            localStorage.setItem('weakKeys', JSON.stringify(merged));
        }
    }, [gameState]);


    const handleArchiveGhost = async (playerData) => {
        if (!auth.currentUser) {
            addToast({ message: "Neural link required: Sign in to archive ghosts to Vault", type: "warning" });
            setShowAuth(true);
            return;
        }

        const raceText = winnerData?.text || text;
        const isUs = playerData.id === socket?.id;
        const keystrokes = playerData.keystrokes?.length > 0
            ? playerData.keystrokes
            : (isUs ? keystrokesRef.current : null);
        if (!raceText || !keystrokes?.length) return;

        const ghostId = `ghost_${Date.now()}`;
        const newGhost = {
            id: ghostId,
            operatorName: playerData.name,
            wpm: playerData.wpm,
            accuracy: playerData.accuracy || 100,
            keystrokes,
            text: raceText,
            timestamp: new Date().toISOString()
        };

        try {
            const existing = loadData('ghostLibrary', []);
            saveData('ghostLibrary', [...existing, newGhost]);

            // UI Feedback
            addToast({ message: `Ghost of ${playerData.name} archived to local vault!`, type: 'success' });
        } catch (err) {
            console.error("Failed to archive ghost:", err);
            addToast({ message: "Archive protocol failed. Check storage allocation.", type: 'error' });
        }
    };

    // UI Renderers
    const renderLobby = () => {
        if (!roomId) {
            return (
                <div className="flex flex-col items-center justify-center h-full max-w-md mx-auto space-y-8 faded-ui flex-1 relative">
                    <button
                        onClick={() => { socket?.disconnect(); navigate('/'); }}
                        className="absolute -top-12 left-0 flex items-center gap-2 text-slate-500 hover:text-primary transition-colors font-bold uppercase tracking-widest text-xs group"
                    >
                        <ChevronLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                        Back to Dashboard
                    </button>
                    <div className="text-center w-full">
                        <h2 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">Multiplayer Arena</h2>
                        <p className="text-slate-500 dark:text-slate-400 mb-8">Race against your friends in real-time</p>

                        <button
                            onClick={handleCreateRoom}
                            disabled={isCreating}
                            className="w-full py-4 bg-primary text-background-dark font-bold rounded-xl hover:bg-primary/90 transition-colors shadow-[0_0_20px_rgba(0,245,212,0.3)] flex items-center justify-center gap-2 text-lg disabled:opacity-70 disabled:cursor-wait"
                        >
                            {isCreating ? (
                                <>
                                    <span className="w-5 h-5 border-2 border-background-dark border-t-transparent rounded-full animate-spin" />
                                    Creating Node...
                                </>
                            ) : (
                                <><Network className="w-6 h-6" /> Create New Room</>
                            )}
                        </button>

                        <div className="flex items-center gap-4 my-8">
                            <div className="flex-1 h-px bg-slate-300 dark:bg-slate-700"></div>
                            <span className="text-slate-400 dark:text-slate-500 font-medium uppercase tracking-widest text-xs">OR</span>
                            <div className="flex-1 h-px bg-slate-300 dark:bg-slate-700"></div>
                        </div>

                        <form onSubmit={handleJoinRoom} className="flex gap-2">
                            <input
                                type="text"
                                value={joinInput}
                                onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                                placeholder="ENTER ROOM CODE..."
                                className="flex-1 bg-white dark:bg-slate-800/50 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-primary uppercase tracking-widest text-center font-bold"
                                maxLength={4}
                            />
                            <button
                                type="submit"
                                className="px-6 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-white font-bold rounded-xl transition-colors flex items-center justify-center"
                            >
                                <ArrowRight className="w-5 h-5" />
                            </button>
                        </form>
                    </div>
                </div>
            );
        }

        return (
            <div className="max-w-4xl mx-auto w-full faded-ui flex-1 flex flex-col pt-12">
                <header className="flex items-center justify-between whitespace-nowrap border-b border-solid border-primary/20 py-6 mb-8 shrink-0 bg-white dark:bg-slate-800/20 px-8 rounded-t-2xl shadow-sm">
                    <div className="flex items-center gap-3">
                        <Network className="text-primary w-6 h-6" />
                        <h2 className="text-slate-900 dark:text-slate-100 text-xl font-bold leading-tight tracking-tight">Room Code: <span className="text-primary tracking-widest">{roomId}</span></h2>
                    </div>
                    <button onClick={copyRoomCode} className="group flex items-center gap-2 px-4 py-2 rounded-lg border border-primary text-primary hover:bg-primary/10 transition-colors text-sm font-bold">
                        <Copy className="w-4 h-4" />
                        <span>Copy Invite</span>
                    </button>
                </header>

                <div className="flex justify-end mb-4 px-4">
                    <button
                        onClick={handleExitLobby}
                        className="px-6 py-2 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-red-500 hover:text-white transition-all shadow-lg"
                    >
                        Exit Lobby
                    </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10 px-4">
                    {players.map((p, i) => (
                        <div key={p.id} className="bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/50 rounded-xl p-6 flex items-center gap-4 relative overflow-hidden shadow-sm">
                            {p.id === socket?.id && <div className="absolute top-0 left-0 w-1 h-full bg-primary" />}
                            <div className="w-12 h-12 rounded-full border border-primary/20 bg-primary/10 flex items-center justify-center font-bold text-xl text-primary">
                                {p.name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                                    {p.name} {p.id === socket?.id && <span className="text-xs font-medium bg-primary/20 text-primary px-2 py-0.5 rounded">You</span>}
                                </h3>
                                <p className="text-sm text-slate-500 dark:text-slate-400">{players[0]?.id === p.id ? 'Host' : 'Player'}</p>
                            </div>
                        </div>
                    ))}
                    {[...Array(Math.max(0, 4 - players.length))].map((_, i) => (
                        <div key={`empty-${i}`} className="border border-dashed border-slate-300 dark:border-slate-700/50 rounded-xl p-6 flex items-center justify-center gap-2 opacity-50">
                            <UserPlus className="w-5 h-5 text-slate-400 dark:text-slate-500" />
                            <span className="text-slate-400 dark:text-slate-500 font-medium tracking-wide">Waiting for player...</span>
                        </div>
                    ))}
                </div>

                <div className="flex flex-col items-center gap-6 px-4">
                    {isHost && (
                        <div className="flex flex-col items-center gap-4 w-full max-w-md bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-white/10 shadow-xl rounded-2xl p-6">
                            <span className="text-[10px] font-black uppercase tracking-[0.3em] text-primary">Match Configuration</span>
 
                            <div className="w-full">
                                <span className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2 block">Select Difficulty</span>
                                <div className="flex gap-1 bg-slate-100 dark:bg-slate-800/30 p-1 rounded-xl border border-slate-200 dark:border-slate-700/30 w-full">
                                    {['easy', 'medium', 'hard'].map((d) => (
                                        <button
                                            key={d}
                                            onClick={() => setDifficulty(d)}
                                            className={`flex-1 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all border ${difficulty === d
                                                    ? 'bg-primary/10 text-primary border-primary/20 shadow-[0_0_15px_rgba(0,245,212,0.1)]'
                                                    : 'bg-slate-100 border-slate-200 text-slate-500 dark:bg-white/5 dark:border-transparent dark:text-slate-500'
                                                }`}
                                        >
                                            {d}
                                        </button>
                                    ))}
                                </div>
                            </div>
 
                            <div className="w-full">
                                <span className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2 block">Data Stream</span>
                                <div className="flex gap-1 bg-slate-100 dark:bg-slate-800/30 p-1 rounded-xl border border-slate-200 dark:border-slate-700/30 w-full">
                                    <button
                                        onClick={() => setCategory('prose')}
                                        className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all border ${category === 'prose'
                                                ? 'bg-primary/10 text-primary border-primary/20 shadow-[0_0_15px_rgba(0,245,212,0.1)]'
                                                : 'bg-slate-100 border-slate-200 text-slate-500 dark:bg-white/5 dark:border-transparent dark:text-slate-500'
                                            }`}
                                    >
                                        <FileText className="w-3.5 h-3.5" /> Prose
                                    </button>
                                    <button
                                        onClick={() => setCategory('code')}
                                        className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all border ${category === 'code'
                                                ? 'bg-primary/10 text-primary border-primary/20 shadow-[0_0_15px_rgba(0,245,212,0.1)]'
                                                : 'bg-slate-100 border-slate-200 text-slate-500 dark:bg-white/5 dark:border-transparent dark:text-slate-500'
                                            }`}
                                    >
                                        <Code className="w-3.5 h-3.5" /> Code
                                    </button>
                                </div>
                            </div>
 
                            <div className="w-full">
                                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2.5 block">Practice Mode</span>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => setMode('time')}
                                        className={`flex-1 py-3 rounded-xl border font-bold text-xs uppercase tracking-wider transition-all cursor-pointer ${mode === 'time' ? 'bg-primary text-white dark:text-slate-950 border-primary shadow-xs' : 'bg-slate-100 border-slate-200 text-slate-500 dark:bg-white/5 dark:border-transparent dark:text-slate-400'}`}
                                    >
                                        <Timer className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" /> Time
                                    </button>
                                    <button
                                        onClick={() => setMode('length')}
                                        className={`flex-1 py-3 rounded-xl border font-bold text-xs uppercase tracking-wider transition-all cursor-pointer ${mode === 'length' ? 'bg-primary text-white dark:text-slate-950 border-primary shadow-xs' : 'bg-slate-100 border-slate-200 text-slate-500 dark:bg-white/5 dark:border-transparent dark:text-slate-400'}`}
                                    >
                                        <Target className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" /> Length
                                    </button>
                                </div>
                            </div>
 
                            {mode === 'time' && (
                                <div className="w-full">
                                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2.5 block">Duration (Seconds)</span>
                                    <div className="flex gap-2">
                                        {[30, 60, 120].map((d) => (
                                            <button
                                                key={d}
                                                onClick={() => setDuration(d)}
                                                className={`flex-1 py-3 rounded-xl border font-bold text-base transition-all cursor-pointer ${duration === d ? 'bg-primary text-white dark:text-slate-950 border-primary shadow-xs' : 'bg-slate-100 border-slate-200 text-slate-500 dark:bg-white/5 dark:border-transparent dark:text-slate-400'}`}
                                            >
                                                {d}s
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
 
                            {mode === 'length' && (
                                <div className="w-full">
                                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2.5 block">Target Lines</span>
                                    <div className="flex gap-2">
                                        {[5, 10, 15, 20].map((l) => (
                                            <button
                                                key={l}
                                                onClick={() => setTargetLines(l)}
                                                className={`flex-1 py-3 rounded-xl border font-bold text-base transition-all cursor-pointer ${targetLines === l ? 'bg-primary text-white dark:text-slate-950 border-primary shadow-xs' : 'bg-slate-100 border-slate-200 text-slate-500 dark:bg-white/5 dark:border-transparent dark:text-slate-400'}`}
                                            >
                                                {l}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {isHost ? (
                        <button
                            onClick={handleStartRace}
                            disabled={players.length < 1}
                            className="px-10 py-4 bg-primary text-white dark:text-slate-950 font-bold rounded-2xl hover:opacity-90 transition-all shadow-md shadow-primary/20 disabled:opacity-50 disabled:shadow-none flex items-center gap-2 text-base uppercase tracking-wider cursor-pointer"
                        >
                            <Play className="w-5 h-5 fill-current" /> Start Race Now
                        </button>
                    ) : (
                        <div className="px-10 py-4 border border-primary/30 text-primary font-bold rounded-xl bg-primary/5 flex items-center gap-3">
                            <div className="w-2 h-2 rounded-full bg-primary animate-ping" />
                            Waiting for host to start...
                        </div>
                    )}
                </div>
            </div>
        );
    };

    const renderRace = () => {
        const ghostProgress = text.length > 0 ? Math.round((ghostIndex / text.length) * 100) : 0;

        return (
            <div className="flex flex-col gap-6 w-full max-w-6xl mx-auto px-4 py-6">
                {/* Top Full-Width Car Racing Track */}
                <RaceTrackArena
                    players={players}
                    currentUserId={socket?.id}
                    currentWpm={currentWpm}
                    raceMode={raceMode}
                    timeLeft={timeLeft}
                    elapsedTime={elapsedTime}
                    gameState={gameState}
                    championGhost={championGhost}
                    ghostProgress={ghostProgress}
                />

                {/* Bottom Row: Speedometer (Left) + Auto-Scrolling Typing Box (Right) */}
                <div className="flex flex-col md:flex-row items-center md:items-end gap-6 w-full relative">
                    {/* Functional WPM Speedometer Gauge in Bottom-Left Corner */}
                    <div className="hidden md:flex flex-col items-center gap-2 shrink-0 pb-1">
                        <SpeedometerGauge wpm={currentWpm} />
                    </div>

                    {/* Typing Area */}
                    <div className="w-full flex-1 flex flex-col relative">
                        {gameState === 'countdown' && (
                            <div className="absolute inset-0 z-50 flex items-center justify-center bg-white/80 dark:bg-background-dark/80 backdrop-blur-sm rounded-2xl">
                                <div className="text-8xl md:text-9xl font-black text-primary animate-pulse drop-shadow-[0_0_30px_rgba(0,245,212,0.5)]">
                                    {countdown > 0 ? countdown : 'GO!'}
                                </div>
                            </div>
                        )}

                        {gameState === 'grace_period' && graceEndTime && (
                            <div className="absolute top-0 right-0 z-40 bg-red-600 text-white px-5 py-2.5 rounded-bl-2xl rounded-tr-2xl font-black uppercase tracking-[0.2em] text-xs shadow-lg animate-in slide-in-from-top-4 duration-300">
                                10s GRACE PERIOD: {Math.max(0, Math.ceil((graceEndTime - Date.now()) / 1000))}s
                            </div>
                        )}

                        <div
                            className="w-full bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/50 rounded-2xl p-6 md:p-8 shadow-xl relative cursor-text"
                            onClick={() => inputRef.current && inputRef.current.focus()}
                        >
                            {championGhost && championGhost.wpm > 0 && (
                                <div className="mb-3 inline-flex bg-yellow-400/10 border border-yellow-400/30 text-yellow-500 px-3 py-1 rounded-full text-xs font-bold items-center gap-2 shadow-[0_0_10px_rgba(250,204,21,0.2)]">
                                    👑 Champion: {championGhost.name} ({championGhost.wpm} WPM)
                                </div>
                            )}
                            <input
                                ref={inputRef}
                                type="text"
                                value={userInput}
                                onChange={handleInputChange}
                                onKeyDown={handleKeyDown}
                                className="absolute opacity-0 -z-10 focus:outline-none"
                                autoFocus
                                autoComplete="off"
                                autoCorrect="off"
                                autoCapitalize="off"
                                spellCheck="false"
                                disabled={gameState !== 'racing' && gameState !== 'grace_period'}
                            />
                            <div
                                className="text-xl md:text-2xl leading-relaxed font-mono tracking-tight text-left select-none max-h-[190px] overflow-y-auto pr-1 [&::-webkit-scrollbar]:hidden"
                                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                            >
                                {text.split('').map((char, index) => {
                                    let colorClass = "text-slate-400 dark:text-slate-500"; // not typed

                                    if (index < userInput.length) {
                                        const isCorrect = userInput[index] === char;
                                        colorClass = isCorrect ? "text-primary drop-shadow-[0_0_5px_rgba(0,245,212,0.5)]" : "text-red-500 bg-red-500/20";
                                    }

                                    const isActiveTyping = gameState === 'racing' || gameState === 'grace_period';
                                    const isCursor = index === userInput.length && isActiveTyping;
                                    const isGhost = index === ghostIndex && isActiveTyping && championGhost;

                                    return (
                                        <span key={index} className="relative transition-colors duration-75">
                                            {isCursor && (
                                                <span ref={cursorRef} className="absolute left-0 top-0 h-full w-[2px] bg-primary animate-pulse shadow-[0_0_8px_#00f5d4] z-10 -ml-1" />
                                            )}
                                            {isGhost && (
                                                <span className="absolute left-0 top-0 h-full w-[2px] bg-yellow-400/50 shadow-[0_0_8px_rgba(250,204,21,0.5)] z-0 -ml-1 transition-all duration-300 ease-linear" />
                                            )}
                                            <span className={`${colorClass} ${char === ' ' && userInput[index] !== char && index < userInput.length ? 'px-1' : ''}`}>
                                                {char}
                                            </span>
                                        </span>
                                    );
                                })}
                                {userInput.length > 0 && userInput.length === text.length && (gameState === 'racing' || gameState === 'grace_period') && (
                                    <span ref={cursorRef} className="inline-block h-[1.2em] w-[2px] bg-primary animate-pulse shadow-[0_0_8px_#00f5d4] align-middle" />
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    const renderFinished = () => {
        // SCENARIO FIX: If the race ends but winnerData hasn't propagated across the socket yet
        if (!winnerData) {
            return (
                <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-background-dark animate-pulse">
                    <div className="relative">
                        <div className="w-24 h-24 border-4 border-primary/20 rounded-full" />
                        <div className="absolute inset-0 w-24 h-24 border-4 border-primary border-t-transparent rounded-full animate-spin" />
                        <div className="absolute inset-0 w-24 h-24 border-4 border-primary/40 rounded-full animate-pulse scale-110" />
                    </div>
                    <h2 className="text-3xl font-black text-white uppercase tracking-[-0.05em] mt-10 animate-pulse">Syncing Neural Data...</h2>
                    <p className="text-primary/60 font-mono text-xs mt-4 tracking-[0.2em] uppercase">Aggregating distributed race packets</p>
                </div>
            );
        }

        const results = winnerData?.results || [];
        const totalPlayers = results.length || players.length || 1;
        const myIndex = results.findIndex(p => p.id === socket?.id);
        const myRank = myIndex !== -1 ? myIndex + 1 : 1;
        const myResult = myIndex !== -1 ? results[myIndex] : null;

        const correctChars = userInput.split('').filter((char, i) => char === text[i]).length;
        const fallbackAcc = userInput.length > 0 ? Math.round((correctChars / userInput.length) * 100) : 100;
        const myWpm = myResult?.wpm ?? currentWpm ?? 0;
        const myAcc = myResult?.accuracy ?? fallbackAcc;

        const rawTimeSec = parseFloat(myResult?.timeTaken ?? winnerData?.totalElapsedSec ?? 0) || 0;
        const mins = Math.floor(rawTimeSec / 60);
        const secs = (rawTimeSec % 60).toFixed(1).padStart(4, '0');
        const formattedTime = `${mins}:${secs}`;

        return (
            <div className="flex flex-col items-center justify-center w-full max-w-2xl mx-auto py-12 px-4 space-y-6 animate-in fade-in zoom-in-95 duration-300">
                {/* Clean Minimal Race Results Card */}
                <div className="w-full bg-white dark:bg-slate-900/85 border border-slate-200 dark:border-slate-700/60 rounded-2xl overflow-hidden shadow-xl">
                    {/* Header Bar */}
                    <div className="bg-slate-100 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700/60 px-6 py-4 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center text-primary shrink-0">
                                <Flag className="w-5 h-5" />
                            </div>
                            <div>
                                <h2 className="text-lg md:text-xl font-bold text-slate-900 dark:text-white tracking-tight leading-none">
                                    Race Results
                                </h2>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                    {winnerData?.winnerId === socket?.id
                                        ? 'You won the race!'
                                        : `Winner: ${winnerData?.winnerName || 'Unknown'}`}
                                </p>
                            </div>
                        </div>

                        {isHost ? (
                            <button
                                onClick={handlePlayAgain}
                                className="flex items-center gap-2 px-5 py-2.5 bg-primary text-slate-950 font-bold rounded-xl hover:opacity-90 active:scale-95 transition-all text-xs uppercase tracking-wider shadow-sm cursor-pointer shrink-0"
                            >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Race Again
                            </button>
                        ) : (
                            <div className="flex items-center gap-2 px-4 py-2 border border-primary/25 bg-primary/5 text-primary font-semibold rounded-xl text-xs shrink-0">
                                <div className="w-2 h-2 rounded-full bg-primary animate-ping" />
                                Wait for host...
                            </div>
                        )}
                    </div>

                    {/* 2x2 Minimal Stat Grid */}
                    <div className="grid grid-cols-2 divide-y divide-slate-200 dark:divide-slate-800">
                        <div className="p-6 text-center border-r border-slate-200 dark:border-slate-800">
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Placed:</div>
                            <div className="text-3xl md:text-4xl font-black font-mono text-primary">
                                {myRank}<span className="text-xl text-slate-400 dark:text-slate-500">/{totalPlayers}</span>
                            </div>
                        </div>
                        <div className="p-6 text-center">
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Time:</div>
                            <div className="text-3xl md:text-4xl font-black font-mono text-slate-900 dark:text-white">
                                {formattedTime} <span className="text-sm font-sans font-semibold text-slate-400">min</span>
                            </div>
                        </div>
                        <div className="p-6 text-center border-r border-slate-200 dark:border-slate-800">
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Speed:</div>
                            <div className="text-3xl md:text-4xl font-black font-mono text-primary">
                                {myWpm} <span className="text-sm font-sans font-semibold text-slate-400">WPM</span>
                            </div>
                        </div>
                        <div className="p-6 text-center">
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Accuracy:</div>
                            <div className="text-3xl md:text-4xl font-black font-mono text-slate-900 dark:text-white">
                                {myAcc}<span className="text-xl text-slate-400 dark:text-slate-500">%</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Compact Standings & Ghost Archive */}
                {results.length > 0 && (
                    <div className="w-full bg-white dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center text-xs font-semibold text-slate-500 dark:text-slate-400">
                            <span>Standings</span>
                            <span>{results.length} {results.length === 1 ? 'Racer' : 'Racers'}</span>
                        </div>
                        <div className="divide-y divide-slate-200 dark:divide-slate-800/60">
                            {results.map((p, idx) => {
                                const isUs = p.id === socket?.id;
                                const isRowWinner = p.id === winnerData.winnerId;
                                const rowAcc = p.accuracy !== undefined && p.accuracy !== null ? p.accuracy : (isUs ? fallbackAcc : null);

                                return (
                                    <div key={p.id} className={`flex items-center justify-between px-5 py-3 ${isRowWinner ? 'bg-primary/5' : ''}`}>
                                        <div className="flex items-center gap-3 min-w-0">
                                            <span className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${isRowWinner ? 'bg-primary text-slate-950' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'}`}>
                                                {idx + 1}
                                            </span>
                                            <div className="min-w-0">
                                                <div className={`text-sm font-bold truncate flex items-center gap-1.5 ${isUs ? 'text-primary' : 'text-slate-900 dark:text-white'}`}>
                                                    {p.name} {isUs && <span className="text-[11px] font-medium opacity-70">(You)</span>}
                                                </div>
                                                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                                                    {p.wpm} WPM · {rowAcc !== null ? `${rowAcc}% ACC` : '—'} · {Math.round(p.progress || 0)}%
                                                </div>
                                            </div>
                                        </div>
                                        {((p.keystrokes?.length > 0) || (p.wpm > 0) || (p.progress > 0)) && (
                                            <button
                                                onClick={() => handleArchiveGhost(p)}
                                                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-primary hover:border-primary/40 transition-colors shrink-0 cursor-pointer"
                                                title="Archive Ghost"
                                            >
                                                <Download className="w-4 h-4" />
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                <Link
                    to="/"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 font-semibold rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white transition-all text-sm"
                >
                    Return to Dashboard
                </Link>
            </div>
        );
    };

    const renderNickname = () => {
        return (
            <div className="flex flex-col items-center justify-center h-full max-w-md mx-auto space-y-8 animate-in fade-in zoom-in duration-700 mt-20">
                <div className="w-20 h-20 rounded-3xl bg-primary/10 border border-primary/20 flex items-center justify-center mb-4">
                    <UserPlus className="w-10 h-10 text-primary" />
                </div>
                <div className="text-center space-y-2">
                    <h2 className="text-3xl font-black text-white uppercase italic tracking-wider">Identity Required</h2>
                    <p className="text-slate-500 font-medium">Enter your nickname to enter the arena</p>
                </div>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (tempName.trim()) {
                            const name = sanitizeName(tempName.trim()) || 'Operator';
                            localStorage.setItem('playerName', name);
                            playerNameRef.current = name; // update ref immediately, synchronously
                            setPlayerName(name);
                        }
                    }}
                    className="w-full space-y-4"
                >
                    <input
                        type="text"
                        value={tempName}
                        onChange={(e) => setTempName(e.target.value)}
                        placeholder="TYPE NICKNAME..."
                        autoFocus
                        maxLength={15}
                        className="w-full bg-white/5 border-2 border-white/10 rounded-2xl px-6 py-5 text-white placeholder:text-slate-600 focus:outline-none focus:border-primary transition-all text-center font-bold text-xl tracking-widest uppercase"
                    />
                    <button
                        type="submit"
                        disabled={!tempName.trim()}
                        className="w-full py-5 bg-primary text-background-dark font-black rounded-2xl hover:bg-primary/90 transition-all shadow-[0_0_30px_rgba(0,245,212,0.2)] disabled:opacity-50 disabled:shadow-none text-xl uppercase tracking-widest"
                    >
                        Continue to Arena
                    </button>
                </form>
            </div>
        );
    };

    return (
        <div className="layout-container flex flex-col min-h-screen">
            <MobileBanner />
            <main className="flex-1 flex flex-col w-full relative">
                {!playerName ? renderNickname() : (
                    <>
                        {gameState === 'lobby' && renderLobby()}
                        {(gameState === 'racing' || gameState === 'countdown' || gameState === 'grace_period') && renderRace()}
                        {gameState === 'finished' && renderFinished()}
                    </>
                )}
            </main>
            <ToastContainer toasts={toasts} removeToast={removeToast} />
            {showAuth && (
                <AuthModal
                    onClose={() => setShowAuth(false)}
                    onLoginSuccess={() => setShowAuth(false)}
                />
            )}
        </div>
    );
}
