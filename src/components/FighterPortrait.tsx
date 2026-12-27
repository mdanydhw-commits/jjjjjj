import type { CharId } from '../game/types';

interface Props {
  ch: CharId;
}

export function FighterPortrait({ ch }: Props) {
  switch (ch) {
    case 0: // Gojo
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          <defs>
            <radialGradient id="p0bg" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#284c7e" />
              <stop offset="100%" stopColor="#0e1326" />
            </radialGradient>
            <linearGradient id="p0skin" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fae0cb" />
              <stop offset="100%" stopColor="#dfb293" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill="url(#p0bg)" />
          <circle cx="50" cy="48" r="44" fill="none" stroke="#59c8ff" strokeOpacity="0.35" strokeWidth="2" />
          {/* Sorcerer high collar */}
          <path d="M18 100 L26 68 L50 74 L74 68 L82 100 Z" fill="#151726" />
          <path d="M36 72 L50 82 L64 72 L60 100 L40 100 Z" fill="#232c4a" />
          <circle cx="59" cy="83" r="3" fill="#d9b44a" />
          {/* Neck */}
          <rect x="42" y="59" width="16" height="16" rx="6" fill="#dfb293" />
          {/* Head */}
          <path d="M31 35 C30 55, 38 68, 50 69 C62 68, 70 55, 69 35 C69 20, 31 20, 31 35 Z" fill="url(#p0skin)" />
          {/* Blindfold */}
          <path d="M29 36 Q50 32 71 36 L70 49 Q50 46 30 49 Z" fill="#0d0e16" />
          <path d="M33 41 Q50 39 67 41" stroke="#59c8ff" strokeOpacity="0.45" strokeWidth="1.4" fill="none" />
          {/* Nose & smirk */}
          <path d="M50 49 L49 55 L52 56" stroke="#c39273" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          <path d="M43 60 Q51 62 58 58" stroke="#9b6654" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          {/* Spiky white hair */}
          <path
            d="M27 38 L19 26 L30 26 L24 12 L38 19 L43 5 L52 16 L60 4 L64 18 L78 11 L71 26 L82 28 L72 39 Q62 27 50 28 Q38 27 27 38 Z"
            fill="#f2f6ff"
            stroke="#c8d6ef"
            strokeWidth="1"
          />
        </svg>
      );

    case 1: // Sukuna
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          <defs>
            <radialGradient id="p1bg" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#691928" />
              <stop offset="100%" stopColor="#140910" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" fill="url(#p1bg)" />
          {/* Kimono */}
          <path d="M16 100 L25 69 L50 86 L75 69 L84 100 Z" fill="#e6e8f2" />
          <path d="M35 72 L50 88 L65 72" fill="none" stroke="#181820" strokeWidth="5" />
          <path d="M42 86 L50 100 L58 86" fill="#7a1f34" />
          {/* Neck */}
          <rect x="42" y="59" width="16" height="16" rx="5" fill="#d89d7d" />
          {/* Head */}
          <path d="M31 35 C30 56, 39 68, 50 69 C61 68, 70 56, 69 35 C69 20, 31 20, 31 35 Z" fill="#e5af90" />
          {/* Curse markings */}
          <path d="M36 28 Q50 32 64 28" stroke="#16141c" strokeWidth="2.5" fill="none" />
          <path d="M38 33 L44 35 M62 33 L56 35" stroke="#16141c" strokeWidth="2.2" fill="none" />
          <path d="M33 48 L39 51 L34 55 M67 48 L61 51 L66 55" stroke="#16141c" strokeWidth="2.2" fill="none" />
          {/* 4 Crimson Eyes */}
          <ellipse cx="42" cy="41" rx="4.2" ry="2.2" fill="#fff3f3" />
          <circle cx="42" cy="41" r="1.7" fill="#d91e2a" />
          <ellipse cx="58" cy="41" rx="4.2" ry="2.2" fill="#fff3f3" />
          <circle cx="58" cy="41" r="1.7" fill="#d91e2a" />
          <ellipse cx="40" cy="47" rx="3.2" ry="1.6" fill="#fff3f3" />
          <circle cx="40" cy="47" r="1.2" fill="#d91e2a" />
          <ellipse cx="60" cy="47" rx="3.2" ry="1.6" fill="#fff3f3" />
          <circle cx="60" cy="47" r="1.2" fill="#d91e2a" />
          {/* Nose & smirk */}
          <path d="M50 46 L49 53 L52 54" stroke="#b3785a" strokeWidth="1.5" fill="none" />
          <path d="M42 59 Q50 63 59 57" stroke="#6f2828" strokeWidth="2" fill="none" strokeLinecap="round" />
          {/* Spiky pink hair */}
          <path
            d="M28 36 L22 25 L31 24 L27 13 L39 18 L47 7 L54 17 L63 8 L67 19 L77 14 L71 26 L78 30 L70 36 Q58 26 50 26 Q42 26 28 36 Z"
            fill="#e07a8a"
            stroke="#9a4052"
            strokeWidth="1"
          />
        </svg>
      );

    case 2: // Toji
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          <defs>
            <radialGradient id="p2bg" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#1b4d38" />
              <stop offset="100%" stopColor="#0a1216" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" fill="url(#p2bg)" />
          {/* Muscular compression shirt */}
          <path d="M12 100 L22 68 L50 76 L78 68 L88 100 Z" fill="#21262e" />
          <path d="M24 72 Q50 86 76 72" stroke="#3b4350" strokeWidth="2" fill="none" />
          {/* Inventory worm coil */}
          <path d="M20 92 Q45 78 78 88" stroke="#857499" strokeWidth="10" strokeLinecap="round" fill="none" />
          <path d="M20 92 Q45 78 78 88" stroke="#b5a3ca" strokeWidth="3" strokeDasharray="4 6" strokeLinecap="round" fill="none" />
          {/* Neck */}
          <rect x="41" y="57" width="18" height="17" rx="6" fill="#d9aa89" />
          {/* Jaw & Face */}
          <path d="M31 35 L33 56 L42 67 L50 69 L58 67 L67 56 L69 35 C69 20, 31 20, 31 35 Z" fill="#e4b797" />
          {/* Sharp emerald-dark eyes */}
          <path d="M36 40 L46 41.5" stroke="#14151c" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M64 40 L54 41.5" stroke="#14151c" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="42" cy="43.5" rx="3.8" ry="2" fill="#f7f9fb" />
          <circle cx="42.5" cy="43.5" r="1.6" fill="#22352c" />
          <ellipse cx="58" cy="43.5" rx="3.8" ry="2" fill="#f7f9fb" />
          <circle cx="57.5" cy="43.5" r="1.6" fill="#22352c" />
          {/* Lip scar */}
          <path d="M43 58 L57 58" stroke="#8e5a47" strokeWidth="1.6" />
          <path d="M55 54 L61 63" stroke="#a65252" strokeWidth="1.9" strokeLinecap="round" />
          {/* Messy dark hair with bangs */}
          <path
            d="M29 39 Q27 20 50 16 Q73 20 71 39 L65 32 L61 40 L56 30 L50 38 L44 29 L38 39 L34 31 Z"
            fill="#14151c"
          />
        </svg>
      );

    case 3: // Itadori
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          <defs>
            <radialGradient id="p3bg" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#6c1c2f" />
              <stop offset="100%" stopColor="#120c1b" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" fill="url(#p3bg)" />
          {/* Dark jacket + Crimson hood */}
          <path d="M16 100 L25 69 L50 78 L75 69 L84 100 Z" fill="#181b2b" />
          <path d="M26 69 Q50 86 74 69 L68 62 Q50 74 32 62 Z" fill="#c62838" />
          {/* Neck */}
          <rect x="42" y="58" width="16" height="15" rx="6" fill="#e2b493" />
          {/* Face */}
          <path d="M32 36 C32 56, 39 67, 50 68 C61 67, 68 56, 68 36 C68 21, 32 21, 32 36 Z" fill="#f0c5a5" />
          {/* Eyes & lower eye slits */}
          <ellipse cx="42" cy="43" rx="4.2" ry="2.8" fill="#ffffff" />
          <circle cx="42.5" cy="43" r="1.9" fill="#6b4428" />
          <ellipse cx="58" cy="43" rx="4.2" ry="2.8" fill="#ffffff" />
          <circle cx="57.5" cy="43" r="1.9" fill="#6b4428" />
          <path d="M38 49 Q42 50 45 48.5 M55 48.5 Q58 50 62 49" stroke="#2c191c" strokeWidth="1.5" fill="none" />
          {/* Mouth */}
          <path d="M44 58 Q50 61 56 58" stroke="#99614f" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          {/* Undercut + Spiky Salmon Pink Hair */}
          <path d="M31 35 L33 27 L67 27 L69 35 L65 36 L63 29 L37 29 L35 36 Z" fill="#1b1822" />
          <path
            d="M27 32 L22 21 L32 22 L31 11 L43 17 L50 7 L58 17 L69 11 L68 22 L78 21 L73 32 Q60 24 50 25 Q40 24 27 32 Z"
            fill="#f49097"
            stroke="#c4626c"
            strokeWidth="1"
          />
        </svg>
      );

    case 4: // Hello Kitty
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          <defs>
            <radialGradient id="p4bg" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#ff74b7" />
              <stop offset="100%" stopColor="#581239" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" fill="url(#p4bg)" />
          {/* Pink overalls & dress */}
          <path d="M22 100 L30 70 L70 70 L78 100 Z" fill="#ff4d9e" />
          <path d="M38 70 L62 70 L60 100 L40 100 Z" fill="#ff84c1" />
          {/* Cat ears & oval head */}
          <path d="M25 38 L22 14 L42 25 Z" fill="#ffffff" stroke="#e4d6e8" strokeWidth="1.5" />
          <path d="M75 38 L78 14 L58 25 Z" fill="#ffffff" stroke="#e4d6e8" strokeWidth="1.5" />
          <ellipse cx="50" cy="48" rx="30" ry="24" fill="#ffffff" stroke="#e9dbe8" strokeWidth="1.5" />
          {/* Red-Pink signature bow */}
          <ellipse cx="64" cy="24" rx="8" ry="6" transform="rotate(-18 64 24)" fill="#ff2468" />
          <ellipse cx="77" cy="29" rx="7" ry="5.5" transform="rotate(14 77 29)" fill="#ff2468" />
          <circle cx="70.5" cy="26.5" r="4.5" fill="#ff5ca8" stroke="#c81650" strokeWidth="1.2" />
          {/* Eyes, nose, whiskers */}
          <ellipse cx="38" cy="48" rx="2.8" ry="4" fill="#18141c" />
          <ellipse cx="62" cy="48" rx="2.8" ry="4" fill="#18141c" />
          <ellipse cx="50" cy="54" rx="3.8" ry="2.6" fill="#ffd23f" stroke="#d49e18" strokeWidth="1" />
          <ellipse cx="33" cy="55" rx="4.5" ry="2.5" fill="#ff9cc9" opacity="0.65" />
          <ellipse cx="67" cy="55" rx="4.5" ry="2.5" fill="#ff9cc9" opacity="0.65" />
          <path d="M16 44 L28 46 M15 51 L27 51 M17 58 L28 56" stroke="#221b26" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M84 44 L72 46 M85 51 L73 51 M83 58 L72 56" stroke="#221b26" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 5: // Mahoraga
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          <defs>
            <radialGradient id="p5bg" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#4c4a6b" />
              <stop offset="100%" stopColor="#0f0f1a" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" fill="url(#p5bg)" />
          {/* Dharma Wheel behind */}
          <circle cx="50" cy="24" r="19" fill="none" stroke="#f3cc5c" strokeWidth="3" />
          <circle cx="50" cy="24" r="5" fill="#f3cc5c" />
          <path d="M50 3 L50 45 M29 24 L71 24 M35 9 L65 39 M65 9 L35 39" stroke="#f3cc5c" strokeWidth="2.4" />
          {/* Broad pale torso */}
          <path d="M12 100 L22 68 L50 76 L78 68 L88 100 Z" fill="#eceff7" />
          <path d="M32 72 L50 96 L68 72" fill="#181822" />
          {/* Head & wing-ears */}
          <path d="M29 44 L14 33 L28 54 Z" fill="#f2f6ff" />
          <path d="M71 44 L86 33 L72 54 Z" fill="#f2f6ff" />
          <path d="M33 34 C33 56, 39 68, 50 70 C61 68, 67 56, 67 34 C67 21, 33 21, 33 34 Z" fill="#eceff7" />
          {/* Head crest */}
          <path d="M50 22 L43 37 L57 37 Z" fill="#1c1f2c" />
          {/* Glowing crimson eyes + skeletal jaw */}
          <path d="M36 42 L46 45 L39 47 Z" fill="#ff2e4c" />
          <path d="M64 42 L54 45 L61 47 Z" fill="#ff2e4c" />
          <path d="M40 57 L60 57 L57 64 L43 64 Z" fill="#1b1c26" />
          <path d="M44 57 L44 64 M48 57 L48 64 M52 57 L52 64 M56 57 L56 64" stroke="#eceff7" strokeWidth="1.5" />
        </svg>
      );

    case 6: // Megumi
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          <defs>
            <radialGradient id="p6bg" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#16466d" />
              <stop offset="100%" stopColor="#0a101d" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" fill="url(#p6bg)" />
          {/* High-collar dark Jujutsu uniform */}
          <path d="M18 100 L26 67 L50 74 L74 67 L82 100 Z" fill="#171b2c" />
          <path d="M34 65 L39 84 L61 84 L66 65 Z" fill="#233252" />
          {/* Neck */}
          <rect x="43" y="57" width="14" height="14" rx="5" fill="#e0b89c" />
          {/* Face */}
          <path d="M33 36 C33 55, 40 66, 50 67 C60 66, 67 55, 67 36 C67 22, 33 22, 33 36 Z" fill="#f0cbb0" />
          {/* Calm dark-cyan eyes */}
          <path d="M36 41 L46 42.5 M64 41 L54 42.5" stroke="#151926" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="42" cy="44" rx="3.5" ry="2.2" fill="#f5fbff" />
          <circle cx="42" cy="44" r="1.6" fill="#246284" />
          <ellipse cx="58" cy="44" rx="3.5" ry="2.2" fill="#f5fbff" />
          <circle cx="58" cy="44" r="1.6" fill="#246284" />
          <path d="M45 58 L55 58" stroke="#9d6d5a" strokeWidth="1.6" strokeLinecap="round" />
          {/* Sea-urchin wild dark spiky hair */}
          <path
            d="M24 41 L14 30 L27 29 L19 14 L34 21 L35 5 L47 16 L54 4 L60 17 L73 7 L71 22 L85 19 L74 32 L85 38 L71 40 Q60 28 50 29 Q40 28 24 41 Z"
            fill="#151926"
            stroke="#2a3550"
            strokeWidth="1"
          />
        </svg>
      );

    case 7: // Todo
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          <defs>
            <radialGradient id="p7bg" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#56259c" />
              <stop offset="100%" stopColor="#120b24" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" fill="url(#p7bg)" />
          {/* Broad shirtless muscular shoulders & chest */}
          <path d="M8 100 C12 72, 26 66, 50 70 C74 66, 88 72, 92 100 Z" fill="#d3a080" />
          <path d="M30 82 Q42 88 49 82 M51 82 Q58 88 70 82" stroke="#9c664a" strokeWidth="2.2" fill="none" />
          {/* Neck */}
          <rect x="40" y="57" width="20" height="16" rx="5" fill="#cf9c7c" />
          {/* Broad strong jaw */}
          <path d="M31 35 L32 56 L41 68 L50 70 L59 68 L68 56 L69 35 C69 20, 31 20, 31 35 Z" fill="#dfb294" />
          {/* Top-knot hair */}
          <ellipse cx="50" cy="24" rx="18" ry="8" fill="#17161e" />
          <path d="M44 18 Q50 5 57 18 L55 24 L45 24 Z" fill="#17161e" />
          <circle cx="50" cy="20" r="3" fill="#6d30e8" />
          {/* Heavy brows, eyes & long left-cheek scar */}
          <path d="M35 38 L46 41 M65 38 L54 41" stroke="#17161e" strokeWidth="2.8" strokeLinecap="round" />
          <ellipse cx="42" cy="43" rx="3.4" ry="2" fill="#ffffff" />
          <circle cx="42" cy="43" r="1.5" fill="#22191c" />
          <ellipse cx="58" cy="43" rx="3.4" ry="2" fill="#ffffff" />
          <circle cx="58" cy="43" r="1.5" fill="#22191c" />
          <path d="M37 32 L36 62" stroke="#a6484e" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M42 58 Q50 61 58 58" stroke="#7d493b" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );

    case 8: // Goku SSJ
    default:
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          <defs>
            <radialGradient id="p8bg" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#8b620e" />
              <stop offset="100%" stopColor="#141022" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" fill="url(#p8bg)" />
          {/* Orange & Royal Blue Gi */}
          <path d="M14 100 L24 68 L50 82 L76 68 L86 100 Z" fill="#ff6a1a" />
          <path d="M34 72 L50 86 L66 72 L60 100 L40 100 Z" fill="#1d4ed8" />
          {/* Neck */}
          <rect x="42" y="58" width="16" height="16" rx="5" fill="#e2b693" />
          {/* Face */}
          <path d="M32 37 C32 56, 39 67, 50 68 C61 67, 68 56, 68 37 C68 24, 32 24, 32 37 Z" fill="#f2caa8" />
          {/* Fierce golden brows + turquoise SSJ eyes */}
          <path d="M35 40 L46 43 M65 40 L54 43" stroke="#e5b31a" strokeWidth="2.6" strokeLinecap="round" />
          <ellipse cx="42" cy="44" rx="3.8" ry="2.2" fill="#ffffff" />
          <circle cx="42.2" cy="44" r="1.7" fill="#19d4be" />
          <ellipse cx="58" cy="44" rx="3.8" ry="2.2" fill="#ffffff" />
          <circle cx="57.8" cy="44" r="1.7" fill="#19d4be" />
          <path d="M44 59 Q50 57 56 59" stroke="#99614b" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          {/* Golden SSJ Hair Spikes */}
          <path
            d="M27 36 L14 23 L29 22 L21 8 L39 16 L46 2 L53 15 L63 3 L67 17 L82 9 L72 24 L86 26 L73 37 L63 29 L57 38 L50 28 L43 38 L37 29 Z"
            fill="#ffd83b"
            stroke="#d89d14"
            strokeWidth="1.2"
          />
        </svg>
      );
  }
}
