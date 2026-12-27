; Cartouche de mesure de RetroEmu, « MIRE 01 »
; MBC1 + RAM + pile, 64 Kio de ROM (4 banques), 8 Kio de RAM
;
;   Croix : déplace le réticule    A : onde (SCX modifié à chaque ligne)
;   B : palette par ligne          Start : fige l'aiguille
;   Select : page « 40 objets »
;
; Ce programme sert à faire travailler toutes les parties émulées : DMA vers
; l'OAM à chaque image, fenêtre, interruptions VBlank, STAT et timer, banques
; de ROM, RAM de cartouche, manette.

    INCLUDE "police.inc"

DEF rP1   EQU $FF00
DEF rDIV  EQU $FF04
DEF rTIMA EQU $FF05
DEF rTMA  EQU $FF06
DEF rTAC  EQU $FF07
DEF rIF   EQU $FF0F
DEF rLCDC EQU $FF40
DEF rSTAT EQU $FF41
DEF rSCY  EQU $FF42
DEF rSCX  EQU $FF43
DEF rLY   EQU $FF44
DEF rLYC  EQU $FF45
DEF rDMA  EQU $FF46
DEF rBGP  EQU $FF47
DEF rOBP0 EQU $FF48
DEF rOBP1 EQU $FF49
DEF rWY   EQU $FF4A
DEF rWX   EQU $FF4B
DEF rIE   EQU $FFFF

DEF MBC_RAM    EQU $0000        ; écrire $0A ouvre la RAM de cartouche
DEF MBC_BANQUE EQU $2000        ; numéro de la banque visible en $4000

DEF wOAM      EQU $C000         ; copie de travail de l'OAM, 160 octets
DEF wImage    EQU $C100         ; compteur d'images, 3 octets BCD
DEF wSec      EQU $C103
DEF wMin      EQU $C104
DEF wTics     EQU $C105
DEF wPage     EQU $C106
DEF wAngle    EQU $C107
DEF wTouches  EQU $C108         ; bit 0 à 7 : A B Select Start Droite Gauche Haut Bas
DEF wNouveau  EQU $C109
DEF wRetX     EQU $C10A
DEF wRetY     EQU $C10B
DEF wPret     EQU $C10C
DEF wPause    EQU $C10D
DEF wBandeau  EQU $C120         ; 3 lignes de 20 tuiles

DEF hDMA      EQU $FF80
DEF hPhase    EQU $FF90
DEF hTeinte   EQU $FF91
DEF hN        EQU $FF92

DEF BASE      EQU %11100011     ; écran, fenêtre en $9C00, tuiles en $8800, objets, fond
DEF PALETTE   EQU %11100100

SECTION "VBlank", ROM0[$0040]
    jp EnVBlank
SECTION "STAT", ROM0[$0048]
    jp EnLigne
SECTION "Timer", ROM0[$0050]
    jp EnTimer
SECTION "Serie", ROM0[$0058]
    reti
SECTION "Manette", ROM0[$0060]
    reti

SECTION "Entree", ROM0[$0100]
    nop
    jp Debut

SECTION "Programme", ROM0[$0150]
Debut:
    di
    ld sp, $E000
    call EteintEcran

    ld hl, $C000
    ld bc, $0200
.zero:
    xor a
    ld [hl+], a
    dec bc
    ld a, b
    or c
    jr nz, .zero

    ld hl, RoutineDMA
    ld de, hDMA
    ld bc, FinDMA - RoutineDMA
    call Copie

    ; Tuiles : banque 1. Les 128 premières vont en $9000, les suivantes en $8800.
    ld a, 1
    ld [MBC_BANQUE], a
    ld hl, Fond
    ld de, $9000
    ld bc, $0800
    call Copie
    ld de, $8800
    ld bc, $0800
    call Copie
    ld hl, Motifs
    ld de, $8000
    ld bc, 64
    call Copie

    ld hl, Gabarit
    ld de, wBandeau
    ld bc, 60
    call Copie
    call PoseFond

    ld a, 84
    ld [wRetX], a
    ld a, 120
    ld [wRetY], a

    ; La RAM de cartouche compte les démarrages.
    ld a, $0A
    ld [MBC_RAM], a
    ld hl, $A002
    inc [hl]
    xor a
    ld [MBC_RAM], a

    ld a, PALETTE
    ldh [rBGP], a
    ldh [rOBP0], a
    ld a, %10010000
    ldh [rOBP1], a
    ld a, 120
    ldh [rWY], a
    ldh [rLYC], a
    ld a, 7
    ldh [rWX], a
    ld a, 192               ; 4096 Hz / 64 = 64 interruptions par seconde
    ldh [rTMA], a
    ldh [rTIMA], a
    ld a, %100
    ldh [rTAC], a
    ld a, %01000000         ; STAT : interruption quand LY = LYC
    ldh [rSTAT], a
    ld a, BASE
    ldh [rLCDC], a
    xor a
    ldh [rIF], a
    ld a, %00000111         ; VBlank, STAT, timer
    ldh [rIE], a
    ei

Boucle:
    halt
    nop
    ld a, [wPret]
    or a
    jr z, Boucle
    xor a
    ld [wPret], a
    call LitTouches
    call Avance
    call PlaceObjets
    call EcritBandeau
    ld a, [wNouveau]
    bit 2, a
    call nz, ChangePage
    jr Boucle

; --- Interruptions ---------------------------------------------------------

EnVBlank:
    push af
    push bc
    push de
    push hl
    call hDMA
    ld a, PALETTE
    ldh [rBGP], a
    xor a
    ldh [rSCX], a
    ld de, wBandeau
    ld hl, $9C00
    ld c, 3
.ligne:
    ld b, 20
.tuile:
    ld a, [de]
    inc de
    ld [hl+], a
    dec b
    jr nz, .tuile
    push de
    ld de, 12
    add hl, de
    pop de
    dec c
    jr nz, .ligne
    ld a, 1
    ld [wPret], a
    pop hl
    pop de
    pop bc
    pop af
    reti

; Fin de chaque ligne quand A ou B est tenu : règle SCX et la palette de la suivante.
EnLigne:
    push af
    push hl
    ldh a, [rLY]
    cp 119
    jr nc, .fin
    inc a
    ld l, a
    ldh a, [hPhase]
    or a
    jr z, .teinte
    add l
    ld l, a
    ld h, HIGH(Onde)
    ld a, [hl]
    ldh [rSCX], a
.teinte:
    ldh a, [hTeinte]
    or a
    jr z, .fin
    ld l, a
    ldh a, [rLY]
    add l
    rrca
    rrca
    rrca
    and 3
    add LOW(Teintes)
    ld l, a
    ld h, HIGH(Teintes)
    ld a, [hl]
    ldh [rBGP], a
.fin:
    pop hl
    pop af
    reti

EnTimer:
    push af
    push hl
    ld hl, wTics
    inc [hl]
    ld a, [hl]
    and 63
    jr nz, .fin
    ld hl, wSec
    ld a, [hl]
    add 1
    daa
    cp $60
    jr c, .sec
    ld a, [wMin]
    add 1
    daa
    ld [wMin], a
    xor a
.sec:
    ld [hl], a
    ld a, $0A               ; l'heure est aussi gardée dans la RAM sauvegardée
    ld [MBC_RAM], a
    ld a, [wSec]
    ld [$A000], a
    ld a, [wMin]
    ld [$A001], a
    xor a
    ld [MBC_RAM], a
.fin:
    pop hl
    pop af
    reti

RoutineDMA:                 ; exécutée en HRAM, seule mémoire libre pendant le DMA
    ld a, HIGH(wOAM)
    ldh [rDMA], a
    ld a, 40
.attend:
    dec a
    jr nz, .attend
    ret
FinDMA:

; --- Une image ---------------------------------------------------------------

LitTouches:
    ld a, $20               ; bit 4 à 0 : croix
    ldh [rP1], a
    ldh a, [rP1]
    ldh a, [rP1]
    cpl
    and $0F
    swap a
    ld b, a
    ld a, $10               ; bit 5 à 0 : boutons
    ldh [rP1], a
    ldh a, [rP1]
    ldh a, [rP1]
    ldh a, [rP1]
    ldh a, [rP1]
    cpl
    and $0F
    or b
    ld b, a
    ld a, $30
    ldh [rP1], a
    ld a, [wTouches]
    xor b
    and b
    ld [wNouveau], a
    ld a, b
    ld [wTouches], a
    ret

Avance:
    ld hl, wImage           ; compteur décimal sur 6 chiffres
    ld a, [hl]
    add 1
    daa
    ld [hl+], a
    ld a, [hl]
    adc 0
    daa
    ld [hl+], a
    ld a, [hl]
    adc 0
    daa
    ld [hl], a

    ld a, [wNouveau]
    bit 3, a
    jr z, .suite
    ld a, [wPause]
    xor 1
    ld [wPause], a
.suite:
    ld a, [wPause]
    or a
    jr nz, .croix
    ld hl, wAngle
    inc [hl]
.croix:
    ld a, [wTouches]
    ld b, a
    ld hl, wRetX
    bit 4, b
    jr z, .g
    inc [hl]
.g: bit 5, b
    jr z, .h
    dec [hl]
.h: ld hl, wRetY
    bit 6, b
    jr z, .b
    dec [hl]
.b: bit 7, b
    jr z, .effets
    inc [hl]

.effets:                    ; A : onde, B : palette ; sinon une seule interruption par image
    ld c, %01000000
    xor a
    bit 0, b
    jr z, .onde
    ldh a, [hPhase]
    add 2
    or 1
    ld c, %00001000
.onde:
    ldh [hPhase], a
    xor a
    bit 1, b
    jr z, .pal
    ldh a, [hTeinte]
    inc a
    jr nz, .tn
    inc a
.tn:
    ld c, %00001000
.pal:
    ldh [hTeinte], a
    ld a, c
    ldh [rSTAT], a
    ret

PlaceObjets:
    ld a, [wPage]
    or a
    jr nz, PageObjets
    ld a, 3                 ; table de l'aiguille : 16 octets par angle, banque 3
    ld [MBC_BANQUE], a
    ld de, wOAM
    ld a, [wAngle]
    call AdresseAngle
    ld b, 7
.point:
    ld a, [hl+]
    ld [de], a
    inc e
    ld a, [hl+]
    ld [de], a
    inc e
    xor a
    ld [de], a
    inc e
    ld [de], a
    inc e
    dec b
    jr nz, .point
    ld a, [wAngle]          ; traînée : trois points clairs, un peu en retard
    sub 7
    call AdresseAngle
    ld a, l
    add 8
    ld l, a
    ld b, 3
.trainee:
    ld a, [hl+]
    ld [de], a
    inc e
    ld a, [hl+]
    ld [de], a
    inc e
    ld a, 1
    ld [de], a
    inc e
    ld a, $10
    ld [de], a
    inc e
    dec b
    jr nz, .trainee
    ld a, [wRetY]
    ld [de], a
    inc e
    ld a, [wRetX]
    ld [de], a
    inc e
    ld a, 2
    ld [de], a
    inc e
    xor a
    ld [de], a
    inc e
.cache:
    xor a
    ld [de], a
    inc e
    ld a, e
    cp 160
    jr nz, .cache
    ret

AdresseAngle:               ; hl = Aiguille + a * 16
    ld l, a
    swap a
    and $0F
    add HIGH(Aiguille)
    ld h, a
    ld a, l
    swap a
    and $F0
    ld l, a
    ret

PageObjets:                 ; 40 objets sur une courbe de Lissajous, tables en banque 2
    ld a, 2
    ld [MBC_BANQUE], a
    ld de, wOAM
    ld a, [wAngle]
    ld b, a
    add a
    ld c, a
    ld a, 40
.objet:
    ldh [hN], a
    ld h, HIGH(SinY)
    ld l, c
    ld a, [hl]
    ld [de], a
    inc e
    ld h, HIGH(SinX)
    ld l, b
    ld a, [hl]
    ld [de], a
    inc e
    ld a, 3
    ld [de], a
    inc e
    ldh a, [hN]
    and 1
    swap a
    ld [de], a
    inc e
    ld a, b
    add 6
    ld b, a
    ld a, c
    add 19
    ld c, a
    ldh a, [hN]
    dec a
    jr nz, .objet
    ret

EcritBandeau:
    ld hl, wBandeau + 7     ; IMAGE 00000
    ld a, [wImage + 2]
    and $0F
    inc a
    ld [hl+], a
    ld a, [wImage + 1]
    call Hexa
    ld a, [wImage]
    call Hexa
    ld hl, wBandeau + 14    ; 00:00
    ld a, [wMin]
    call Hexa
    inc hl
    ld a, [wSec]
    call Hexa
    ld hl, wBandeau + 26    ; TIMA, DIV
    ldh a, [rTIMA]
    call Hexa
    ld hl, wBandeau + 34
    ldh a, [rDIV]
    call Hexa

    ld hl, Touches          ; masque, colonne, largeur
    ld a, [wTouches]
    ld c, a
    ld b, 8
.touche:
    ld a, [hl+]
    and c
    ld a, 0
    jr z, .relachee
    ld a, T_INVERSE
.relachee:
    ldh [hN], a
    push bc
    ld c, [hl]
    inc hl
    ld b, [hl]
    inc hl
    push hl
    ld h, 0
    ld l, c
    ld de, Gabarit + 40
    add hl, de
    ld d, h
    ld e, l
    ld hl, wBandeau + 40
    ld a, l
    add c
    ld l, a
.lettre:
    push hl
    ld a, [de]
    inc de
    ld h, a
    ldh a, [hN]
    add h
    pop hl
    ld [hl+], a
    dec b
    jr nz, .lettre
    pop hl
    pop bc
    dec b
    jr nz, .touche
    ret

Hexa:                       ; écrit a en deux chiffres à partir de hl
    push af
    swap a
    and $0F
    inc a
    ld [hl+], a
    pop af
    and $0F
    inc a
    ld [hl+], a
    ret

; --- Changement de page ---------------------------------------------------------

ChangePage:
    ld a, [wPage]
    xor 1
    ld [wPage], a
    di
    call EteintEcran
    call PoseFond
    ld a, BASE
    ldh [rLCDC], a
    xor a
    ldh [rIF], a
    ei
    ret

EteintEcran:                ; couper l'écran hors VBlank abîme une vraie dalle
    ldh a, [rLCDC]
    bit 7, a
    ret z
.attend:
    ldh a, [rLY]
    cp 144
    jr nz, .attend
    xor a
    ldh [rLCDC], a
    ret

PoseFond:
    ld a, 1
    ld [MBC_BANQUE], a
    ld hl, PlanMire
    ld a, [wPage]
    or a
    jr z, .choisi
    ld hl, PlanObjets
.choisi:
    ld de, $9800
    ld c, 15
.ligne:
    ld b, 20
.tuile:
    ld a, [hl+]
    ld [de], a
    inc de
    dec b
    jr nz, .tuile
    ld b, 12
.marge:
    xor a
    ld [de], a
    inc de
    dec b
    jr nz, .marge
    dec c
    jr nz, .ligne
    ret

Copie:                      ; bc octets de hl vers de ; hl continue
    ld a, [hl+]
    ld [de], a
    inc de
    dec bc
    ld a, b
    or c
    jr nz, Copie
    ret

Gabarit:
    db " IMAGE 00000  00:00 "
    db " TIMA 00  DIV 00    "
    db " < > ^ v  A B SE ST "

Touches:                    ; masque, colonne, largeur
    db %00100000, 1, 1, %00010000, 3, 1, %01000000, 5, 1, %10000000, 7, 1
    db %00000001, 10, 1, %00000010, 12, 1, %00000100, 14, 2, %00001000, 17, 2

SECTION "Tables", ROM0[$0700]
Onde:
    INCBIN "onde.bin"
Teintes:
    db %11100100, %11100101, %11111001, %11101001

SECTION "Images", ROMX[$4000], BANK[1]
Fond:
    INCBIN "fond.2bpp"
Motifs:
    INCBIN "objets.2bpp"
PlanMire:
    INCBIN "mire.plan"
PlanObjets:
    INCBIN "objets.plan"

SECTION "Lissajous", ROMX[$4000], BANK[2]
SinX:
    INCBIN "sinx.bin"
SinY:
    INCBIN "siny.bin"

SECTION "Aiguille", ROMX[$4000], BANK[3]
Aiguille:
    INCBIN "aiguille.bin"
