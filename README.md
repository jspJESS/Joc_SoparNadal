# 🎄 Joc Secret del Sopar de Nadal

Aplicació web mòbil perquè deu convidats juguin a missions secretes durant un sopar de Nadal. Cada persona accedeix a la seva targeta amb un QR individual, marca les missions aconseguides i consulta el progrés propi i el del grup. Quan el grup arriba a l’objectiu configurat, es revela el missatge sorpresa.

El projecte actual està connectat a **Supabase** per desar les dades compartides i desplegat a **Vercel** com a web estàtica. La interfície és adaptable a mòbils i ordinadors i no necessita instal·lació al dispositiu dels convidats.

## Especificacions generals

- **10 comensals** amb codis QR individuals; el QR recupera la targeta assignada a cada plaça.
- Pantalla inicial amb les normes del joc i registre d’un nom o àlies.
- Nombre de missions configurable per comensal: **3 per defecte**, amb un límit de 1 a 10.
- Seguiment del progrés individual i global, actualitzat periòdicament.
- Objectiu global configurable (**95 % per defecte**) i missatge sorpresa editable.
- Panell d’organització per consultar el progrés, administrar missions, preparar-ne el repartiment, generar/imprimir els QRs i reiniciar la partida.
- Les missions amb nombre d’aparicions fix es reparteixen primer. La resta s’assignen aleatòriament, evitant duplicats per comensal sempre que hi hagi missions disponibles.

## Funcionament

1. L’organitzador obre `admin.html`, entra al panell i configura les missions i els paràmetres del joc.
2. Genera una previsualització del repartiment i l’aplica. Pot reiniciar les caselles o conservar les que continuïn assignades a la mateixa missió.
3. Des del panell, prepara i imprimeix els deu QRs per repartir-los als convidats.
4. Cada convidat escaneja el seu QR, accepta les normes, introdueix un àlies i marca les missions completades.
5. El progrés es desa a Supabase i el panell i les targetes el consulten periòdicament. En assolir l’objectiu global apareix la sorpresa.

## Desplegament actual

El repositori està importat i connectat amb Vercel. És una aplicació estàtica: els fitxers HTML, CSS i JavaScript se serveixen directament, sense pas de compilació ni servidor propi. La URL pública vigent es consulta al projecte de Vercel; no s’inclou aquí cap URL d’administració ni dada privada.

- `index.html`: accés dels convidats (l’entrada amb QR incorpora el codi individual a la URL).
- `admin.html`: panell de l’organitzador.
- Els canvis publicats a la branca connectada es despleguen a través de la integració Git de Vercel.
- Supabase és el servei de base de dades compartida; la configuració de connexió del client és a `js/config.js`.

## Detalls tècnics

### Tecnologies i arquitectura

- HTML5, CSS i JavaScript nadiu amb mòduls ES; no hi ha framework ni gestor de paquets al repositori.
- El client Supabase JS v2 es carrega des d’un CDN i invoca funcions PostgreSQL (RPC).
- La base de dades és PostgreSQL a Supabase. L’esquema defineix `players`, `missions`, `assignments`, `game_settings` i `admin_secrets`.
- L’esquema activa Row Level Security (RLS) a les taules; les operacions del client es fan mitjançant les funcions RPC definides a `supabase/schema.sql`.
- El client actualitza l’estat aproximadament cada sis segons mentre la pàgina és visible.

### Fitxers principals

| Ruta | Responsabilitat |
| --- | --- |
| `index.html` | Interfície de convidats: normes, àlies, missions i indicadors de progrés. |
| `admin.html` | Panell: progrés en directe, missions i repartiment, QRs i configuració. |
| `css/styles.css` | Estils responsius i estils d’impressió. |
| `js/config.js` | URL i clau pública de Supabase, interval d’actualització i valors per defecte. |
| `js/db.js` | Accés a dades i interfície comuna per als modes Supabase i demostració local. |
| `js/player.js` | Lògica de la pantalla de convidats. |
| `js/admin.js` | Lògica del panell d’organització. |
| `js/distribution.js` | Algorisme de repartiment de missions. |
| `js/missions-seed.js` | Missions inicials emprades en la demostració local. |
| `js/snow.js` | Efecte visual de neu. |
| `supabase/schema.sql` | Esquema, funcions RPC i dades inicials per a una instal·lació nova. |
| `supabase/upgrade-slots.sql`, `supabase/fix-reset.sql` | Actualitzacions per a bases de dades antigues; no són necessàries en una instal·lació nova amb l’esquema actual. |

### Dades i accés

Cada plaça de jugador té un token propi associat al QR. El token permet recuperar les missions d’aquell jugador, desar-ne l’àlies i actualitzar-ne les caselles; no s’han d’afegir tokens individuals a la documentació pública. Les funcions d’administració requereixen el PIN configurat per l’organitzador.

La URL de Supabase i la clau **publishable/anon** són valors de client, no contrasenyes. No publiquis mai claus `service_role`, credencials de base de dades, tokens privats ni el PIN d’administració. El PIN s’ha de canviar des de la configuració del panell abans d’utilitzar el joc en un entorn compartit.

## Configuració i execució

### Instal·lació actual

La connexió existent a Supabase ja està configurada a `js/config.js`. En el desplegament actual, no cal tornar a executar l’esquema ni substituir la configuració. Consulta la URL del lloc desplegat al tauler de Vercel i obre `/admin.html` per preparar la partida o `/` per a la pàgina d’entrada.

### Crear una instal·lació pròpia

1. Crea un projecte a Supabase i executa `supabase/schema.sql` des del SQL Editor. Aquest pas és per a una base de dades nova, no per a la instància ja operativa.
2. Configura `SUPABASE_URL` i la clau pública publishable/anon del nou projecte a `js/config.js`. No hi posis mai una clau `service_role`.
3. Importa el repositori a Vercel i desplega’l com a web estàtica des de l’arrel del projecte, sense comanda de build.
4. Canvia el PIN d’administració i verifica el funcionament amb els QRs generats pel panell.

### Prova local

Cal servir els fitxers mitjançant un servidor HTTP local perquè el projecte utilitza mòduls JavaScript. Per exemple, amb Python:

```bash
python -m http.server 8080
```

Després obre `http://localhost:8080/` o `http://localhost:8080/admin.html`. Si la configuració de Supabase no està definida o conté els valors d’exemple, l’aplicació utilitza el mode de demostració local, que desa l’estat al `localStorage` del navegador i no el comparteix entre dispositius.


## Panell configuració admin

[Panell Administrador](https://missio-sopar-nadal.vercel.app/admin.html).
