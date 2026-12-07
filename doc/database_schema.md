# SIDEWAY — Database Schema

**Version:** 1.0  
**Database:** MongoDB Atlas  
**ODM:** Mongoose

## 1. users

Stores registered user accounts and profile information.

| Field          | Type     | Description                    |
| -------------- | -------- | ------------------------------ |
| \_id           | ObjectId | Primary identifier             |
| username       | String   | Unique username                |
| displayName    | String   | Display name                   |
| email          | String   | Unique email                   |
| passwordHash   | String   | Argon2id hash                  |
| profilePicture | String   | Private/public media reference |
| bio            | String   | Short profile description      |
| status         | String   | active / suspended             |
| lastSeenAt     | Date     | Last activity                  |
| createdAt      | Date     | Account creation               |
| updatedAt      | Date     | Last update                    |

Indexes:

- Unique username (case-insensitive normalized value).
- Unique normalized email.

## 2. sessions

Stores active authentication sessions.

| Field     | Type     | Description          |
| --------- | -------- | -------------------- |
| \_id      | ObjectId | Session identifier   |
| userId    | ObjectId | Reference to users   |
| tokenHash | String   | Hashed session token |
| expiresAt | Date     | Expiration           |
| createdAt | Date     | Creation time        |

Indexes:

- userId.
- TTL index on expiresAt.

## 3. connectionRequests

Stores requests between two users.

| Field      | Type     | Description                               |
| ---------- | -------- | ----------------------------------------- |
| \_id       | ObjectId | Request identifier                        |
| senderId   | ObjectId | Request sender                            |
| receiverId | ObjectId | Request receiver                          |
| status     | String   | pending / accepted / rejected / cancelled |
| createdAt  | Date     | Creation time                             |
| updatedAt  | Date     | Last update                               |

Indexes:

- senderId + receiverId.
- receiverId + status.
- Prevent duplicate pending requests through transactional application logic.

## 4. conversations

Stores one-to-one conversations.

| Field          | Type              | Description                       |
| -------------- | ----------------- | --------------------------------- |
| \_id           | ObjectId          | Conversation identifier           |
| participants   | Array of ObjectId | Exactly two user IDs              |
| participantKey | String            | Canonical unique participant pair |
| lastMessageId  | ObjectId          | Latest message                    |
| createdAt      | Date              | Creation time                     |
| updatedAt      | Date              | Last update                       |

Indexes:

- Unique participantKey.
- participants.

Rule: Every conversation must have exactly two distinct participants.

## 5. messages

Stores messages sent inside conversations.

| Field          | Type     | Description                   |
| -------------- | -------- | ----------------------------- |
| \_id           | ObjectId | Message identifier            |
| conversationId | ObjectId | Conversation reference        |
| senderId       | ObjectId | Sender                        |
| type           | String   | text / image / document       |
| text           | String   | Message content               |
| attachmentId   | ObjectId | Optional attachment reference |
| createdAt      | Date     | Message timestamp             |
| editedAt       | Date     | Optional edit timestamp       |
| deletedAt      | Date     | Optional deletion timestamp   |

Indexes:

- conversationId + createdAt.
- senderId + createdAt.

Rules:

- Only conversation participants can access messages.
- Validate message type and content.
- Use cursor-based pagination.
- Never trust senderId supplied by the client.

## 6. notifications

Stores notifications for individual users.

| Field       | Type     | Description                                        |
| ----------- | -------- | -------------------------------------------------- |
| \_id        | ObjectId | Notification ID                                    |
| userId      | ObjectId | Recipient                                          |
| type        | String   | message / connection_request / connection_accepted |
| referenceId | ObjectId | Related record                                     |
| isRead      | Boolean  | Read status                                        |
| createdAt   | Date     | Creation time                                      |

Indexes:

- userId + isRead + createdAt.

## 7. blocks

Stores blocked relationships.

| Field     | Type     | Description     |
| --------- | -------- | --------------- |
| \_id      | ObjectId | Block ID        |
| blockerId | ObjectId | User who blocks |
| blockedId | ObjectId | Blocked user    |
| createdAt | Date     | Creation time   |

Indexes:

- Unique blockerId + blockedId.
- blockedId.

## 8. reports

Stores abuse and moderation reports.

| Field          | Type     | Description                                |
| -------------- | -------- | ------------------------------------------ |
| \_id           | ObjectId | Report ID                                  |
| reporterId     | ObjectId | Reporting user                             |
| reportedUserId | ObjectId | Reported account                           |
| conversationId | ObjectId | Optional conversation                      |
| reason         | String   | Report category                            |
| description    | String   | Additional details                         |
| status         | String   | pending / reviewing / resolved / dismissed |
| createdAt      | Date     | Creation time                              |

Indexes:

- status + createdAt.
- reporterId + createdAt.

## 9. Data Relationships

- One user can own multiple sessions.
- One user can send and receive connection requests.
- An accepted connection can have one conversation.
- Every conversation has exactly two participants.
- A conversation contains multiple messages.
- A user can receive multiple notifications.
- A user can block multiple other users.
- A user can submit multiple reports.

## 10. Database Security Rules

1. Never store plaintext passwords.
2. Never store raw session tokens.
3. Never expose passwordHash or tokenHash through APIs.
4. Enforce authorization at the backend.
5. Validate ObjectIds and document ownership.
6. Prevent unauthorized conversation access.
7. Use database indexes for critical lookups.
8. Use transactions where multiple related writes must succeed together.
9. Apply retention and deletion policies.
10. Do not store uploaded file contents directly in MongoDB.

## 11. Future Considerations

The following are intentionally deferred:

- End-to-end encryption key storage.
- Message retention configuration.
- Attachment lifecycle and cleanup.
- Account deletion and data export.
- Advanced moderation workflows.
- Multi-device session management.
