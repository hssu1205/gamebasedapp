import React, { useState, useEffect, useRef } from 'react';
import './App.css';

// 1. 초급 한국어 단어 및 뜻 데이터 (10쌍)
interface VocabItem {
  word: string;
  meaning: string;
}

const VOCAB_DATA: VocabItem[] = [
  { word: '학교', meaning: '공부하는 곳' },
  { word: '친구', meaning: '함께 노는 친한 사람' },
  { word: '음식', meaning: '먹는 것 (밥, 빵 등)' },
  { word: '병원', meaning: '아플 때 치료받는 곳' },
  { word: '버스', meaning: '여럿이 타는 큰 차' },
  { word: '시장', meaning: '물건을 사고 파는 곳' },
  { word: '가족', meaning: '함께 사는 가족 구성원' },
  { word: '날씨', meaning: '비, 눈, 맑음 등의 상태' },
  { word: '숙제', meaning: '해야 하는 공부 과제' },
  { word: '운동', meaning: '건강을 위해 몸을 움직임' }
];

// 카드 인터페이스 정의
interface Card {
  id: string;
  type: 'word' | 'meaning';
  content: string;
  matchId: number; // 단어와 그에 짝맞는 의미가 같은 matchId를 가짐
  isFlipped: boolean;
  isMatched: boolean;
  status: 'normal' | 'correct' | 'incorrect';
}

// 랭킹 항목 인터페이스
interface RankingItem {
  nickname: string;
  attempts: number;
  date: string;
}

function App() {
  // --- React States ---
  const [gameState, setGameState] = useState<'START' | 'PLAYING' | 'FINISHED'>('START');
  const [cards, setCards] = useState<Card[]>([]);
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [attempts, setAttempts] = useState<number>(0);
  const [matchedCount, setMatchedCount] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  
  // 랭킹 & 닉네임 입력 관련
  const [rankings, setRankings] = useState<RankingItem[]>([]);
  const [nickname, setNickname] = useState<string>('');
  const [isNicknameSubmitted, setIsNicknameSubmitted] = useState<boolean>(false);
  const [isChecking, setIsChecking] = useState<boolean>(false);

  // Web Audio API Context 레퍼런스
  const audioCtxRef = useRef<AudioContext | null>(null);

  // --- 오디오 초기화 및 효과음 생성 (Web Audio API) ---
  const initAudioContext = () => {
    if (!audioCtxRef.current) {
      // 브라우저 호환성 지원
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioContextClass) {
        audioCtxRef.current = new AudioContextClass();
      }
    }
    // 오디오 컨텍스트가 정지 상태(suspended)인 경우 재개
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
  };

  // 카드 뒤집기 소리 (짧은 스윕 톤)
  const playFlipSound = () => {
    if (!soundEnabled) return;
    initAudioContext();
    const ctx = audioCtxRef.current;
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(350, ctx.currentTime + 0.08);

    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.08);
  };

  // 정답 소리 (도-미-솔 아르페지오)
  const playCorrectSound = () => {
    if (!soundEnabled) return;
    initAudioContext();
    const ctx = audioCtxRef.current;
    if (!ctx) return;

    const playTone = (freq: number, delay: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);

      gain.gain.setValueAtTime(0, ctx.currentTime + delay);
      gain.gain.linearRampToValueAtTime(0.2, ctx.currentTime + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + delay + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + duration);
    };

    // 도 (C5: 523.25Hz), 미 (E5: 659.25Hz), 솔 (G5: 783.99Hz)
    playTone(523.25, 0, 0.25);
    playTone(659.25, 0.08, 0.25);
    playTone(783.99, 0.16, 0.45);
  };

  // 오답 소리 (낮고 무거운 슬라이드 톤)
  const playIncorrectSound = () => {
    if (!soundEnabled) return;
    initAudioContext();
    const ctx = audioCtxRef.current;
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    // 220Hz (A3) 에서 130Hz (C3 근처) 로 슬라이드
    osc.frequency.setValueAtTime(220, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(130, ctx.currentTime + 0.35);

    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);

    // 높은 주파수 차단을 위한 필터 추가로 부드러운 소리 생성
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, ctx.currentTime);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  };

  // --- 생명주기 및 초기화 ---
  // 로컬스토리지에서 랭킹 정보 읽어오기
  useEffect(() => {
    const savedRankings = localStorage.getItem('korean_vocab_game_rankings');
    if (savedRankings) {
      try {
        setRankings(JSON.parse(savedRankings));
      } catch (e) {
        console.error('Failed to parse rankings from localStorage', e);
      }
    }
  }, []);

  // --- 게임 시작 및 리셋 기능 ---
  const startGame = () => {
    initAudioContext(); // 사용자 인터랙션 시작 시 오디오 활성화
    
    // 카드 생성
    const newCards: Card[] = [];
    VOCAB_DATA.forEach((item, index) => {
      // 1. 단어 카드 생성
      newCards.push({
        id: `word-${index}`,
        type: 'word',
        content: item.word,
        matchId: index,
        isFlipped: false,
        isMatched: false,
        status: 'normal'
      });
      // 2. 의미 카드 생성
      newCards.push({
        id: `meaning-${index}`,
        type: 'meaning',
        content: item.meaning,
        matchId: index,
        isFlipped: false,
        isMatched: false,
        status: 'normal'
      });
    });

    // Fisher-Yates 셔플 알고리즘으로 무작위 섞기
    for (let i = newCards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [newCards[i], newCards[j]] = [newCards[j], newCards[i]];
    }

    setCards(newCards);
    setSelectedCard(null);
    setAttempts(0);
    setMatchedCount(0);
    setNickname('');
    setIsNicknameSubmitted(false);
    setIsChecking(false);
    setGameState('PLAYING');
  };

  // --- 카드 클릭 핸들러 ---
  const handleCardClick = (clickedCard: Card) => {
    // 클릭이 무시되는 조건:
    // 1. 정답 확인 락(isChecking) 상태일 때
    // 2. 이미 뒤집힌 카드일 때
    // 3. 이미 짝이 맞춰져서 비활성화된 카드일 때
    if (isChecking || clickedCard.isFlipped || clickedCard.isMatched) {
      return;
    }

    // "단어 카드 2장 또는 의미 카드 2장을 연속으로 고르면 짝 비교가 되지 않도록"
    // 첫 번째 카드가 골라져 있다면, 두 번째 카드는 반드시 다른 타입이어야 함.
    if (selectedCard && selectedCard.type === clickedCard.type) {
      // 동일 유형의 카드는 선택 무시
      return;
    }

    // 카드 뒤집기 소리 재생
    playFlipSound();

    // 카드 상태 뒤집힘으로 변경
    setCards(prevCards =>
      prevCards.map(c => (c.id === clickedCard.id ? { ...c, isFlipped: true } : c))
    );

    // 첫 번째 카드 선택
    if (!selectedCard) {
      setSelectedCard(clickedCard);
      return;
    }

    // 두 번째 카드 선택 (이제 짝 비교 시작)
    const card1 = selectedCard;
    const card2 = clickedCard;

    setAttempts(prev => prev + 1);
    setIsChecking(true);

    if (card1.matchId === card2.matchId) {
      // --- 정답인 경우 ---
      playCorrectSound();
      
      // 상태 변경: 'correct' 상태 부여 (테두리 하이라이트 효과용)
      setCards(prevCards =>
        prevCards.map(c =>
          c.id === card1.id || c.id === card2.id ? { ...c, status: 'correct' } : c
        )
      );

      // 0.8초 후 보드에서 삭제 및 카드 매칭 완료 처리
      setTimeout(() => {
        setCards(prevCards =>
          prevCards.map(c =>
            c.id === card1.id || c.id === card2.id ? { ...c, isMatched: true } : c
          )
        );
        setSelectedCard(null);
        setIsChecking(false);
        setMatchedCount(prev => {
          const nextCount = prev + 1;
          // 모든 짝(10개)을 다 맞추면 게임 종료
          if (nextCount === VOCAB_DATA.length) {
            setTimeout(() => {
              setGameState('FINISHED');
            }, 800);
          }
          return nextCount;
        });
      }, 800);

    } else {
      // --- 오답인 경우 ---
      playIncorrectSound();

      // 상태 변경: 'incorrect' 상태 부여 (흔들림 효과용)
      setCards(prevCards =>
        prevCards.map(c =>
          c.id === card1.id || c.id === card2.id ? { ...c, status: 'incorrect' } : c
        )
      );

      // 1.2초 후 카드를 다시 뒤집고 정상 상태로 복구
      setTimeout(() => {
        setCards(prevCards =>
          prevCards.map(c =>
            c.id === card1.id || c.id === card2.id
              ? { ...c, isFlipped: false, status: 'normal' }
              : c
          )
        );
        setSelectedCard(null);
        setIsChecking(false);
      }, 1200);
    }
  };

  // --- 랭킹 등록 핸들러 ---
  const handleRankingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nickname.trim()) return;

    const newRankItem: RankingItem = {
      nickname: nickname.trim(),
      attempts: attempts,
      date: new Date().toLocaleDateString('ko-KR', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    };

    // 기존 랭킹에 새 기록 추가 후 정렬 (시도 횟수 오름차순)
    const updatedRankings = [...rankings, newRankItem]
      .sort((a, b) => a.attempts - b.attempts)
      .slice(0, 5); // 상위 5명 필터링

    setRankings(updatedRankings);
    localStorage.setItem('korean_vocab_game_rankings', JSON.stringify(updatedRankings));
    setIsNicknameSubmitted(true);
  };

  return (
    <div className="app-container">
      {/* 게임 타이틀 헤더 */}
      <header className="game-header">
        <h1 className="game-title">한국어 어휘 카드게임</h1>
        <p className="game-subtitle">단어 카드와 알맞은 의미 카드를 연결해 어휘를 배워보세요!</p>
      </header>

      {/* 1. 시작 화면 */}
      {gameState === 'START' && (
        <main className="card-panel">
          <div className="start-illust">🎮📖</div>
          <div className="start-intro">재미있게 익히는 한국어 기초 단어</div>
          
          <button className="btn btn-primary" onClick={startGame} style={{ fontSize: '1.2rem', padding: '0.8rem 2.5rem', marginBottom: '1.5rem' }}>
            게임 시작
          </button>

          {/* 랭킹 리스트 표시 */}
          <div className="ranking-section">
            <h3 className="ranking-title">🏆 명예의 전당 (Top 5)</h3>
            {rankings.length === 0 ? (
              <p style={{ color: '#94a3b8', fontSize: '0.9rem', textAlign: 'center', margin: '1rem 0' }}>
                아직 등록된 기록이 없습니다. 첫 주인공이 되어보세요!
              </p>
            ) : (
              <ul className="ranking-list">
                {rankings.map((rank, index) => (
                  <li key={index} className="ranking-item">
                    <span className={`rank-badge rank-${index + 1 <= 3 ? index + 1 : 'other'}`}>
                      {index + 1}
                    </span>
                    <span className="rank-name">{rank.nickname}</span>
                    <span className="rank-attempts">{rank.attempts}회 시도</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </main>
      )}

      {/* 2. 게임 화면 */}
      {gameState === 'PLAYING' && (
        <main style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {/* 현황 상태 표시줄 */}
          <div className="status-bar">
            <div className="status-item">
              <span>🔄 시도 횟수:</span>
              <span className="status-value">{attempts}회</span>
            </div>
            
            <div className="status-item">
              <span>⭐ 맞춘 짝:</span>
              <span className="status-value">{matchedCount} / 10</span>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {/* 소리 On/Off 버튼 */}
              <button 
                type="button"
                className="btn-icon" 
                onClick={() => setSoundEnabled(!soundEnabled)}
                title={soundEnabled ? "소리 끄기" : "소리 켜기"}
              >
                {soundEnabled ? '🔊' : '🔇'}
              </button>

              {/* 처음 화면으로 (포기) */}
              <button 
                type="button"
                className="btn btn-outline" 
                onClick={() => setGameState('START')}
                style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}
              >
                그만하기
              </button>
            </div>
          </div>

          {/* 카드 격자 보드 */}
          <div className="game-board">
            {cards.map((card) => {
              // 카드의 CSS 클래스명 계산
              const typeClass = card.type === 'word' ? 'card-word' : 'card-meaning';
              const flipClass = card.isFlipped ? 'flipped' : '';
              const matchClass = card.isMatched ? 'matched' : '';
              const statusClass = card.status !== 'normal' ? card.status : '';
              
              // 첫 번째 카드를 고른 후, 동일 유형 카드는 클릭되지 않게 disabled 스타일 부여
              const isDisabled = selectedCard && selectedCard.type === card.type && !card.isFlipped && !card.isMatched;
              const disabledClass = isDisabled ? 'disabled' : '';

              return (
                <div
                  key={card.id}
                  className={`card-container ${typeClass} ${flipClass} ${matchClass} ${statusClass} ${disabledClass}`}
                  onClick={() => handleCardClick(card)}
                >
                  <div className="card-inner">
                    {/* 카드 뒷면 */}
                    <div className="card-back">
                      <span className="card-icon">{card.type === 'word' ? '✍️' : '💡'}</span>
                      <span className="card-label">
                        {card.type === 'word' ? '단어' : '의미'}
                      </span>
                    </div>

                    {/* 카드 앞면 */}
                    <div className="card-front">
                      {card.content}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </main>
      )}

      {/* 3. 게임 결과 화면 */}
      {gameState === 'FINISHED' && (
        <main className="card-panel">
          <div className="start-illust">🎉</div>
          <h2 style={{ color: '#1e293b', marginBottom: '0.5rem' }}>게임 완료!</h2>
          <p style={{ color: '#475569', fontSize: '1.1rem', marginBottom: '1.5rem' }}>
            축하합니다! 단어의 짝을 모두 맞추셨습니다.
          </p>

          <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '16px', marginBottom: '2rem' }}>
            <span style={{ fontSize: '1rem', color: '#64748b' }}>최종 시도 횟수</span>
            <div style={{ fontSize: '2.5rem', fontWeight: 800, color: 'var(--accent-color)', marginTop: '0.2rem' }}>
              {attempts}회
            </div>
          </div>

          {/* 닉네임 입력 양식 */}
          {!isNicknameSubmitted ? (
            <form onSubmit={handleRankingSubmit} className="nickname-form">
              <label htmlFor="nickname" style={{ fontWeight: 700, color: '#334155', fontSize: '0.95rem' }}>
                랭킹에 등록할 닉네임을 입력해 주세요:
              </label>
              <input
                id="nickname"
                type="text"
                maxLength={10}
                placeholder="닉네임 (최대 10자)"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="nickname-input"
                required
              />
              <button type="submit" className="btn btn-primary" style={{ width: '100%', maxWidth: '300px', justifyContent: 'center' }}>
                랭킹 등록하기
              </button>
            </form>
          ) : (
            <div style={{ color: '#059669', fontWeight: 700, marginBottom: '1.5rem' }}>
              ✓ 랭킹 등록이 완료되었습니다!
            </div>
          )}

          {/* 등록 직후 랭킹 최신 버전 보여주기 */}
          <div className="ranking-section" style={{ marginTop: '1.5rem' }}>
            <h3 className="ranking-title">🏆 실시간 랭킹 (Top 5)</h3>
            <ul className="ranking-list">
              {rankings.map((rank, index) => (
                <li key={index} className="ranking-item">
                  <span className={`rank-badge rank-${index + 1 <= 3 ? index + 1 : 'other'}`}>
                    {index + 1}
                  </span>
                  <span className="rank-name">{rank.nickname}</span>
                  <span className="rank-attempts">{rank.attempts}회 시도</span>
                </li>
              ))}
            </ul>
          </div>

          <div style={{ marginTop: '2rem', display: 'flex', gap: '1rem', justifyContent: 'center' }}>
            <button className="btn btn-outline" onClick={() => setGameState('START')}>
              처음 화면으로
            </button>
            <button className="btn btn-primary" onClick={startGame}>
              다시 시작하기
            </button>
          </div>
        </main>
      )}
    </div>
  );
}

export default App;
