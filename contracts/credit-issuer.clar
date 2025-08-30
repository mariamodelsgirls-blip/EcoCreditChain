;; CreditIssuer.clar
;; Sophisticated smart contract for issuing and managing dual biodiversity-carbon credits
;; as fungible tokens on the Stacks blockchain. Each mint records detailed metadata
;; including biodiversity impact metrics and carbon sequestration amounts.
;; Supports admin controls, pausing, minter management, transfers, burns, and querying.
;; Designed for integration with verification oracles and project registries.

;; Constants
(define-constant CONTRACT_OWNER tx-sender)
(define-constant ERR_UNAUTHORIZED u100)
(define-constant ERR_PAUSED u101)
(define-constant ERR_INVALID_AMOUNT u102)
(define-constant ERR_INVALID_RECIPIENT u103)
(define-constant ERR_INVALID_MINTER u104)
(define-constant ERR_ALREADY_REGISTERED u105)
(define-constant ERR_METADATA_TOO_LONG u106)
(define-constant ERR_INVALID_METADATA u107)
(define-constant ERR_NO_BALANCE u108)
(define-constant ERR_INSUFFICIENT_BALANCE u109)
(define-constant ERR_INVALID_ID u110)
(define-constant ERR_NOT_OWNER u111)
(define-constant MAX_METADATA_LEN u500)
(define-constant MAX_IMPACT_LEN u200)
(define-constant TOKEN_NAME "EcoCredit")
(define-constant TOKEN_SYMBOL "ECC")
(define-constant TOKEN_DECIMALS u6) ;; For fractional credits, e.g., partial tons

;; Data Variables
(define-data-var admin principal CONTRACT_OWNER)
(define-data-var paused bool false)
(define-data-var total-supply uint u0)
(define-data-var mint-counter uint u0)

;; Data Maps
(define-map balances principal uint)
(define-map minters principal bool)
(define-map mint-records
  { id: uint }
  {
    amount: uint,
    recipient: principal,
    metadata: (string-utf8 500),
    timestamp: uint,
    biodiversity-impact: (string-utf8 200),
    carbon-amount: uint,
    project-id: (optional uint),
    verified: bool
  }
)
(define-map retired-credits
  { id: uint }
  {
    amount: uint,
    retiree: principal,
    reason: (string-utf8 200),
    timestamp: uint
  }
)

;; Private Functions
(define-private (is-admin (caller principal))
  (is-eq caller (var-get admin))
)

(define-private (is-minter (caller principal))
  (default-to false (map-get? minters { caller: caller }))
)

(define-private (safe-add (a uint) (b uint))
  (let ((sum (+ a b)))
    (asserts! (>= sum a) (err ERR_INVALID_AMOUNT)) ;; Check for overflow
    (ok sum)
  )
)

(define-private (safe-sub (a uint) (b uint))
  (asserts! (>= a b) (err ERR_INSUFFICIENT_BALANCE))
  (ok (- a b))
)

;; Public Functions

;; Token Metadata
(define-public (get-name)
  (ok TOKEN_NAME)
)

(define-public (get-symbol)
  (ok TOKEN_SYMBOL)
)

(define-public (get-decimals)
  (ok TOKEN_DECIMALS)
)

(define-public (get-total-supply)
  (ok (var-get total-supply))
)

(define-public (get-balance (account principal))
  (ok (default-to u0 (map-get? balances { caller: account })))
)

(define-public (get-mint-record (id uint))
  (ok (map-get? mint-records { id: id }))
)

(define-public (is-minter-check (account principal))
  (ok (is-minter account))
)

(define-public (is-paused)
  (ok (var-get paused))
)

;; Admin Functions
(define-public (set-admin (new-admin principal))
  (begin
    (asserts! (is-admin tx-sender) (err ERR_UNAUTHORIZED))
    (asserts! (not (is-eq new-admin CONTRACT_OWNER)) (err ERR_INVALID_RECIPIENT))
    (var-set admin new-admin)
    (ok true)
  )
)

(define-public (pause-contract)
  (begin
    (asserts! (is-admin tx-sender) (err ERR_UNAUTHORIZED))
    (var-set paused true)
    (ok true)
  )
)

(define-public (unpause-contract)
  (begin
    (asserts! (is-admin tx-sender) (err ERR_UNAUTHORIZED))
    (var-set paused false)
    (ok true)
  )
)

(define-public (add-minter (minter principal))
  (begin
    (asserts! (is-admin tx-sender) (err ERR_UNAUTHORIZED))
    (asserts! (not (is-minter minter)) (err ERR_ALREADY_REGISTERED))
    (map-set minters { caller: minter } true)
    (ok true)
  )
)

(define-public (remove-minter (minter principal))
  (begin
    (asserts! (is-admin tx-sender) (err ERR_UNAUTHORIZED))
    (map-set minters { caller: minter } false)
    (ok true)
  )
)

;; Mint Function
(define-public (mint (amount uint) (recipient principal) (metadata (string-utf8 500)) (biodiversity-impact (string-utf8 200)) (carbon-amount uint) (project-id (optional uint)))
  (let
    (
      (id (+ (var-get mint-counter) u1))
    )
    (asserts! (not (var-get paused)) (err ERR_PAUSED))
    (asserts! (is-minter tx-sender) (err ERR_INVALID_MINTER))
    (asserts! (> amount u0) (err ERR_INVALID_AMOUNT))
    (asserts! (not (is-eq recipient CONTRACT_OWNER)) (err ERR_INVALID_RECIPIENT))
    (asserts! (<= (len metadata) MAX_METADATA_LEN) (err ERR_METADATA_TOO_LONG))
    (asserts! (<= (len biodiversity-impact) MAX_IMPACT_LEN) (err ERR_INVALID_METADATA))
    (try! (safe-add (var-get total-supply) amount))
    (let
      (
        (new-supply (unwrap-panic (safe-add (var-get total-supply) amount)))
        (current-bal (default-to u0 (map-get? balances { caller: recipient })))
      )
      (map-set balances { caller: recipient } (unwrap-panic (safe-add current-bal amount)))
      (var-set total-supply new-supply)
    )
    (map-set mint-records { id: id }
      {
        amount: amount,
        recipient: recipient,
        metadata: metadata,
        timestamp: block-height,
        biodiversity-impact: biodiversity-impact,
        carbon-amount: carbon-amount,
        project-id: project-id,
        verified: false
      }
    )
    (var-set mint-counter id)
    (ok id)
  )
)

;; Verify Mint (for oracle integration)
(define-public (verify-mint (id uint))
  (let ((record (map-get? mint-records { id: id })))
    (asserts! (is-some record) (err ERR_INVALID_ID))
    (asserts! (is-minter tx-sender) (err ERR_INVALID_MINTER))
    (map-set mint-records { id: id } (merge (unwrap-panic record) { verified: true }))
    (ok true)
  )
)

;; Transfer Function
(define-public (transfer (amount uint) (sender principal) (recipient principal))
  (begin
    (asserts! (not (var-get paused)) (err ERR_PAUSED))
    (asserts! (is-eq tx-sender sender) (err ERR_UNAUTHORIZED))
    (asserts! (> amount u0) (err ERR_INVALID_AMOUNT))
    (asserts! (not (is-eq recipient CONTRACT_OWNER)) (err ERR_INVALID_RECIPIENT))
    (let ((sender-bal (default-to u0 (map-get? balances { caller: sender }))))
      (asserts! (>= sender-bal amount) (err ERR_INSUFFICIENT_BALANCE))
      (map-set balances { caller: sender } (unwrap-panic (safe-sub sender-bal amount)))
      (let ((recip-bal (default-to u0 (map-get? balances { caller: recipient }))))
        (map-set balances { caller: recipient } (unwrap-panic (safe-add recip-bal amount)))
      )
      (ok true)
    )
  )
)

;; Burn Function (Retire credits)
(define-public (burn (amount uint) (reason (string-utf8 200)))
  (let ((id (+ (var-get mint-counter) u1)))
    (asserts! (not (var-get paused)) (err ERR_PAUSED))
    (asserts! (> amount u0) (err ERR_INVALID_AMOUNT))
    (asserts! (<= (len reason) MAX_IMPACT_LEN) (err ERR_INVALID_METADATA))
    (let ((bal (default-to u0 (map-get? balances { caller: tx-sender }))))
      (asserts! (>= bal amount) (err ERR_INSUFFICIENT_BALANCE))
      (map-set balances { caller: tx-sender } (unwrap-panic (safe-sub bal amount)))
      (var-set total-supply (unwrap-panic (safe-sub (var-get total-supply) amount)))
      (map-set retired-credits { id: id }
        {
          amount: amount,
          retiree: tx-sender,
          reason: reason,
          timestamp: block-height
        }
      )
      (var-set mint-counter id)
      (ok id)
    )
  )
)

;; Get Retired Credit
(define-public (get-retired-credit (id uint))
  (ok (map-get? retired-credits { id: id }))
)

;; Batch Mint (for efficiency)
(define-public (batch-mint (recipients (list 10 { recip: principal, amt: uint, meta: (string-utf8 500), bio: (string-utf8 200), carb: uint, proj: (optional uint) })))
  (begin
    (asserts! (not (var-get paused)) (err ERR_PAUSED))
    (asserts! (is-minter tx-sender) (err ERR_INVALID_MINTER))
    (fold batch-mint-iter recipients (ok u0))
  )
)

(define-private (batch-mint-iter (entry { recip: principal, amt: uint, meta: (string-utf8 500), bio: (string-utf8 200), carb: uint, proj: (optional uint) }) (prev (response uint uint)))
  (let ((res (unwrap! prev (err ERR_UNAUTHORIZED))))
    (match (mint (get amt entry) (get recip entry) (get meta entry) (get bio entry) (get carb entry) (get proj entry))
      id (ok (+ res u1))
      err (err err)
    )
  )
)

;; Read-only function for total carbon
(define-read-only (get-total-carbon)
  (fold sum-carbon (map-values mint-records) u0)
)

(define-private (sum-carbon (record { amount: uint, recipient: principal, metadata: (string-utf8 500), timestamp: uint, biodiversity-impact: (string-utf8 200), carbon-amount: uint, project-id: (optional uint), verified: bool }) (acc uint))
  (+ acc (get carbon-amount record))
)

;; Update metadata (admin only)
(define-public (update-mint-metadata (id uint) (new-meta (string-utf8 500)))
  (let ((record (map-get? mint-records { id: id })))
    (asserts! (is-some record) (err ERR_INVALID_ID))
    (asserts! (is-admin tx-sender) (err ERR_UNAUTHORIZED))
    (asserts! (<= (len new-meta) MAX_METADATA_LEN) (err ERR_METADATA_TOO_LONG))
    (map-set mint-records { id: id } (merge (unwrap-panic record) { metadata: new-meta }))
    (ok true)
  )
)