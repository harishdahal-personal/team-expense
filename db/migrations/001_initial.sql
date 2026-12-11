-- Sathibhai Expense Tracker: Azure SQL Database schema (T-SQL), migration 001
-- Money is stored as whole cents (BIGINT) so balances never drift from rounding.
-- A "member" is a person in the fund. A member can exist before they ever log in
-- (an admin adds them), and is linked to a login the first time they sign in.

CREATE TABLE dbo.Teams (
  TeamId        INT IDENTITY(1,1) PRIMARY KEY,
  Name          NVARCHAR(100) NOT NULL,
  CurrencySymbol NVARCHAR(4)  NOT NULL DEFAULT N'$',
  AlertBelowCents BIGINT      NOT NULL DEFAULT 2000,
  CreatedAt     DATETIME2(0)  NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE dbo.Members (
  MemberId      INT IDENTITY(1,1) PRIMARY KEY,
  TeamId        INT           NOT NULL REFERENCES dbo.Teams(TeamId),
  DisplayName   NVARCHAR(60)  NOT NULL,
  Email         NVARCHAR(254) NULL,            -- used to link a first-time login to the member an admin created
  AuthSubject   NVARCHAR(200) NULL,            -- the identity provider's stable user id (token "sub" claim)
  Role          VARCHAR(10)   NOT NULL DEFAULT 'user' CHECK (Role IN ('admin','user')),
  IsActive      BIT           NOT NULL DEFAULT 1,
  CreatedAt     DATETIME2(0)  NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX UX_Members_AuthSubject ON dbo.Members(TeamId, AuthSubject) WHERE AuthSubject IS NOT NULL;
CREATE UNIQUE INDEX UX_Members_TeamEmail   ON dbo.Members(TeamId, Email) WHERE Email IS NOT NULL;

CREATE TABLE dbo.Transactions (
  TransactionId     BIGINT IDENTITY(1,1) PRIMARY KEY,
  TeamId            INT          NOT NULL REFERENCES dbo.Teams(TeamId),
  Type              VARCHAR(10)  NOT NULL CHECK (Type IN ('deposit','expense')),
  AmountCents       BIGINT       NOT NULL CHECK (AmountCents > 0),
  TxDate            DATE         NOT NULL,
  Category          VARCHAR(20)  NULL,          -- expenses only: court, shuttles, racket, repairs, gear, other
  Note              NVARCHAR(80) NULL,
  -- deposit: the member who paid money in. expense: the member who paid out of pocket, or NULL when paid from the fund.
  MemberId          INT          NULL REFERENCES dbo.Members(MemberId),
  CreatedByMemberId INT          NOT NULL REFERENCES dbo.Members(MemberId),
  CreatedAt         DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT CK_Tx_Deposit_HasMember CHECK (Type <> 'deposit' OR MemberId IS NOT NULL)
);
CREATE INDEX IX_Transactions_Team_Date ON dbo.Transactions(TeamId, TxDate DESC, TransactionId DESC);

-- Who shared an expense. ShareCents holds each person's exact share; shares add up to the expense amount.
CREATE TABLE dbo.TransactionSplits (
  TransactionId BIGINT NOT NULL REFERENCES dbo.Transactions(TransactionId) ON DELETE CASCADE,
  MemberId      INT    NOT NULL REFERENCES dbo.Members(MemberId),
  ShareCents    BIGINT NOT NULL CHECK (ShareCents >= 0),
  PRIMARY KEY (TransactionId, MemberId)
);

-- Who changed what. Entries are only ever added.
CREATE TABLE dbo.AuditLog (
  AuditId       BIGINT IDENTITY(1,1) PRIMARY KEY,
  TeamId        INT           NOT NULL,
  ActorMemberId INT           NOT NULL,
  Action        VARCHAR(40)   NOT NULL,         -- e.g. transaction.create, transaction.delete, member.create
  Detail        NVARCHAR(MAX) NULL,             -- JSON
  At            DATETIME2(0)  NOT NULL DEFAULT SYSUTCDATETIME()
);

-- Balance per member = deposits + expenses they paid out of pocket - their shares of expenses.
-- Fund balance = all deposits - expenses paid from the fund.
GO
CREATE VIEW dbo.MemberBalances AS
SELECT m.TeamId, m.MemberId, m.DisplayName, m.IsActive,
  ISNULL((SELECT SUM(t.AmountCents) FROM dbo.Transactions t WHERE t.MemberId = m.MemberId AND t.Type = 'deposit'), 0)
  + ISNULL((SELECT SUM(t.AmountCents) FROM dbo.Transactions t WHERE t.MemberId = m.MemberId AND t.Type = 'expense'), 0)
  - ISNULL((SELECT SUM(s.ShareCents) FROM dbo.TransactionSplits s WHERE s.MemberId = m.MemberId), 0) AS BalanceCents
FROM dbo.Members m;
GO
