# SIDEWAY — System Architecture

**Version:** 1.0  
**Status:** Approved

## 1. Architecture Style
- Modular monolithic backend.
- Separate React frontend and Node.js backend.
- REST API for standard operations.
- Socket.IO for real-time communication.

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React + Vite |
| Language | JavaScript |
| Styling | Tailwind CSS |
| Backend | Node.js + Express.js |
| Database | MongoDB Atlas |
| Real-time | Socket.IO |
| Validation | Zod |
| Authentication | Server-side sessions |
| Password hashing | Argon2id |
| Deployment | Vercel + Render |

## 3. Backend Modules
- Authentication
- Users and profiles
- Connections
- Conversations
- Messages
- Notifications
- Uploads
- Privacy
- Administration

## 4. Database Collections
- users
- sessions
- connectionRequests
- conversations
- messages
- notifications
- blocks
- reports

Each conversation must contain exactly two participants.

## 5. Authentication Decisions
- Passwords hashed using Argon2id.
- Server-side session management.
- HTTP-only cookies.
- Secure and SameSite cookie settings.
- Session expiration and revocation.
- CSRF protection.

## 6. Real-Time Communication
- Socket.IO.
- Authenticated socket connections.
- Server-authorized conversation rooms.
- Membership verification for every protected event.
- Persistent message storage in MongoDB.

## 7. Security Decisions
- HTTPS/WSS in production.
- Input validation using Zod.
- Rate limiting.
- XSS protection.
- CSRF protection.
- Secure database queries.
- File type and size validation.
- Server-side authorization.
- Secure environment variables.
- Security event logging.

## 8. Privacy Decisions
- Only registered users can access the platform.
- Users connect through exact username or unique user ID.
- No general search or user recommendations.
- No group conversations.
- No voice or video calling.
- Conversations are accessible only to their two participants.
- Blocking restricts communication between users.

## 9. Encryption
- TLS protects data in transit.
- Passwords are never stored in plaintext.
- End-to-end encryption is not yet implemented.
- E2EE requires a separate protocol and key-management design before implementation.

## 10. Deployment
- Frontend: Vercel.
- Backend: Render.
- Database: MongoDB Atlas.
- Private object storage for uploaded files.
- Environment-specific secrets and configurations.

## 11. Architectural Principles
- Security by design.
- Modular and maintainable code.
- Separation of concerns.
- Minimal dependencies.
- Server-side authorization.
- Scalable database design.
- Automated testing before production release.

## 12. Scope Restrictions
SIDEWAY is a public one-to-one messaging platform.

The following features are explicitly excluded:
- Voice calling.
- Video calling.
- Group chats.
- General search.
- User discovery feeds.
- Suggested contacts.