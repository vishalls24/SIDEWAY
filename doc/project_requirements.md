# SIDEWAY — Product Requirements Document (PRD)

**Version:** 1.0  
**Status:** Approved  
**Product:** Public One-to-One Messaging Platform

## 1. Product Overview

SIDEWAY is a public messaging website where registered users can connect using unique usernames or user IDs and communicate through private one-to-one conversations.

The platform focuses on simplicity, privacy, security and reliable communication.

## 2. User Roles

### Guest
- Register an account.
- Log in to an existing account.

### Registered User
- Manage profile.
- Find users using exact usernames or IDs.
- Send and manage connection requests.
- Accept or reject requests.
- Start one-to-one conversations.
- Send and receive messages.
- Share images and documents.
- Manage privacy settings.
- Block users.
- Receive notifications.

### Administrator
- Manage user accounts.
- Suspend accounts.
- Review abuse reports.
- Moderate platform activity.

## 3. Functional Requirements

### 3.1 Authentication
- Public registration.
- Login and logout.
- Unique usernames.
- Email verification.
- Secure password hashing.
- Account recovery.
- Session management.

### 3.2 User Profiles
- Username.
- Display name.
- Profile picture.
- Bio.
- Online/offline status.
- Last seen.

### 3.3 User Connections
- Exact username or unique ID lookup only.
- Display matching user profiles.
- Send connection requests.
- Accept or reject requests.
- Cancel pending requests.
- Remove contacts.
- Block and unblock users.

### 3.4 Messaging
- Private one-to-one conversations.
- Real-time text messaging.
- Message timestamps.
- Sent, delivered and read indicators.
- Message history.
- Message editing and deletion.
- Unread message counts.
- Image sharing.
- Document sharing.

### 3.5 Notifications
- Incoming messages.
- Connection requests.
- Accepted requests.
- Read/unread notification status.
- Notification preferences.

### 3.6 Privacy
- Online visibility controls.
- Last-seen visibility controls.
- Account blocking.
- Protected conversations.
- Restricted profile information.
- Authorized attachment access.

### 3.7 Administration
- Secure administrator access.
- User management.
- Account suspension.
- Abuse reports.
- Moderation tools.
- Security event monitoring.

## 4. Non-Functional Requirements

### Performance
- Responsive interface.
- Efficient database queries.
- Real-time message delivery.
- Paginated message history.

### Security
- HTTPS and secure WebSocket connections.
- Argon2id password hashing.
- Secure HTTP-only cookies.
- CSRF protection.
- XSS protection.
- Rate limiting.
- Input validation.
- Server-side authorization.
- Secure file uploads.

### Reliability
- Persistent message storage.
- Proper error handling.
- Database backups.
- Session expiration.
- Logging and monitoring.

### Accessibility
- Responsive desktop and mobile interface.
- Keyboard accessibility.
- Clear visual feedback.
- Consistent interface components.

## 5. Strictly Excluded Features

- Voice calling.
- Video calling.
- Group chats.
- General search.
- User discovery feeds.
- Suggested users.
- Public chat rooms.

## 6. Technology Stack

- React.js + Vite.
- Tailwind CSS.
- Node.js.
- Express.js.
- MongoDB Atlas.
- Socket.IO.
- Mongoose.
- Zod.
- Argon2id.

## 7. Design Requirements

- Soft and friendly design.
- Lavender and soft blue colour palette.
- Modern messaging interface.
- Light and dark themes.
- Responsive layouts.
- Consistent typography and components.

## 8. Acceptance Criteria

SIDEWAY will be considered ready for production when:

1. Users can securely register and authenticate.
2. Users can find others through exact username or ID.
3. Connection requests work correctly.
4. Private one-to-one conversations work.
5. Messages are persisted and delivered reliably.
6. Media sharing works securely.
7. Privacy and blocking controls work.
8. Unauthorized access is prevented.
9. Core functionality passes automated testing.
10. The platform is deployed and operational.

## 9. Future Development

Potential improvements will be evaluated separately and will not automatically enter the approved scope.

End of document.