# 🎄 Joc Secret del Sopar de Nadal

Web app mòbil (compatible amb **iPhone / iOS** i **Android**) per a 10 comensals amb codis QR individuals, pantalla de normes + àlies, 3 targetes de missions per persona, barra de progrés individual i grupal (objectiu 95% per desbloquejar la sorpresa final) i panell d'administració en directe.

---

## 📁 Estructura del projecte

- `index.html` + `js/player.js`: Pantalla dels comensals (Normes + Nom/Àlies → 3 targetes amb checklist i barres de progrés).
- `admin.html` + `js/admin.js`: Panell d'organitzador protegit per PIN (progrés en directe, editor de missions amb comptador d'aparicions, repartiment de les 30 cartes, impressió dels 10 QRs i configuració).
- `js/config.js`: Connexió a Supabase (si no es configura, arrenca automàticament en **Mode Demo Local**).
- `js/distribution.js`: Algorisme que col·loca primer les missions amb nombre d'aparicions fix i omple la resta aleatòriament fins a 30 (3 per comensal, mai duplicades dins la mateixa persona).
- `supabase/schema.sql`: Script SQL complet per crear les taules, funcions segures i les 20 missions inicials a Supabase.

---

## 🚀 Posada en marxa gratuïta (Supabase + GitHub Pages o Vercel)

### 1. Base de dades gratuïta al núvol (Supabase)
1. Crea un compte gratuït a [supabase.com](https://supabase.com) i crea un nou projecte.
2. Ves a **SQL Editor** → **New query**, enganxa tot el contingut de [`supabase/schema.sql`](./supabase/schema.sql) i prem **Run**.
3. Ves a **Project Settings → API** i copia:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **anon public key**
4. Enganxa tots dos valors a [`js/config.js`](./js/config.js) (`SUPABASE_URL` i `SUPABASE_ANON_KEY`) i puja els canvis al repo.

### 2. Allotjament web gratuït (sense caigudes durant el sopar)
**Opció A — GitHub Pages (més ràpida):**
1. Puja el codi a `https://github.com/jspJESS/Joc_SoparNadal`.
2. Al repositori de GitHub, ves a **Settings → Pages**.
3. A **Source**, tria **Deploy from a branch**, selecciona `main` i carpeta `/ (root)` i prem **Save**.
4. En 1 minut tindràs la teva URL pública (`https://jspjess.github.io/Joc_SoparNadal/`).

**Opció B — Vercel:**
1. Entra a [vercel.com](https://vercel.com) amb el teu GitHub i importa `Joc_SoparNadal`.
2. Prem **Deploy** (no necessita comanda de build).

### 3. Preparar i imprimir els 10 QRs abans del sopar
1. Obre `https://<la-teva-url>/admin.html` des del mòbil o l'ordinador.
2. Entra amb el PIN per defecte: **`2026`** (el pots canviar a **Configuració**).
3. A la pestanya **Missions i Repartiment**, ajusta les frases o posa quantes vegades vols que surti cadascuna entre les 10 targetes (`0` = aleatòria per omplir) i prem **Generar previsualització → Aplicar repartiment**.
4. A la pestanya **Imprimir 10 QRs**, comprova la URL base i prem **Imprimir els 10 QRs** (surt formatat en 2 columnes llest per retallar).

---

## 💻 Provar en local ara mateix

Sense configurar Supabase, l'app arrenca en **Mode Demo Local**. Pots iniciar un servidor local amb Python:

```powershell
python -m http.server 8080
```

Obre `http://localhost:8080/admin.html` (PIN `2026`) o `http://localhost:8080/index.html`.
