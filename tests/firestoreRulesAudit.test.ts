import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..');
const rulesText = readFileSync(resolve(ROOT, 'firestore.rules'), 'utf8');
const indexesJson = JSON.parse(
  readFileSync(resolve(ROOT, 'firestore.indexes.json'), 'utf8')
) as {
  indexes: Array<{
    collectionGroup: string;
    fields: Array<{ fieldPath: string; order: string }>;
  }>;
};

function stripComments(source: string): string {
  return source.replace(/\/\/[^\n]*/g, '');
}

function extractBlock(source: string, header: string): string {
  const start = source.indexOf(header);
  expect(start, `Missing block: ${header}`).toBeGreaterThan(-1);
  let depth = 0;
  let began = false;
  for (let i = start + header.length; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') {
      depth += 1;
      began = true;
    } else if (ch === '}') {
      depth -= 1;
      if (began && depth === 0) {
        return source.slice(start, i + 1);
      }
    }
  }
  throw new Error(`Unclosed block for ${header}`);
}

describe('firestore.rules static & RBAC policy audit (Spec §§4, 5, 8, 10)', () => {
  it('uses rules_version 2, enforces default deny-all, and protects all 3 bootstrap admins with verified email', () => {
    expect(rulesText).toMatch(/rules_version\s*=\s*'2'/);
    expect(rulesText).toContain("'mevohaki@gmail.com'");
    expect(rulesText).toContain("'rafaely@gmail.com'");
    expect(rulesText).toContain("'liel245@gmail.com'");
    expect(rulesText).toContain(
      "authEmail() in ['mevohaki@gmail.com', 'rafaely@gmail.com', 'liel245@gmail.com']"
    );
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain("request.auth.token.firebase.sign_in_provider == 'microsoft.com'");
    expect(rulesText).toContain('isBootstrapAdmin()');
    expect(rulesText).toContain('preapproved_admins');
    expect(rulesText).toContain('preapproved_teachers');
    expect(rulesText).toContain('preapproved_duty');
    expect(rulesText).toContain('isDuty()');
    expect(rulesText).toContain('isWeekendOrHolidayAquariumData(data)');

    const denyBlock = extractBlock(rulesText, 'match /{document=**}');
    expect(denyBlock).toMatch(/allow read, write:\s*if\s*false;/);

    // Regression guard: avoid unrolled Range5 loops that exceed Firestore's 1,000-expression limit
    expect(rulesText).not.toContain('Range5');
  });

  it('enforces users/{uid} strict schema, non-escalating self-provisioning, verified self-upgrade, and 3-admin protection', () => {
    const usersBlock = extractBlock(rulesText, 'match /users/{uid}');
    const validUserFn = extractBlock(rulesText, 'function isValidUser(uid, data)');

    expect(validUserFn).toContain('hasOnlyAllowedFields');
    expect(validUserFn).toContain('hasRequiredFields');
    expect(validUserFn).toContain("'first_name'");
    expect(validUserFn).toContain("'last_name'");
    expect(validUserFn).toContain("'profile_completed'");
    expect(validUserFn).toContain("'graduation_year'");
    expect(validUserFn).toContain('data.graduation_year is int');
    expect(validUserFn).toContain('data.graduation_year >= 2027');
    expect(validUserFn).toContain('data.graduation_year <= 2032');
    expect(validUserFn).toContain("'fcmTokens'");
    expect(validUserFn).toContain("'notificationsEnabled'");
    expect(validUserFn).toContain("'lastTokenUpdate'");
    expect(validUserFn).toContain('isValidFcmTokenList(data.fcmTokens)');

    // Self-create: strict owner match, lowercase authEmail, active, server timestamp, role check
    expect(usersBlock).toContain('isOwner(uid)');
    expect(usersBlock).toContain('isValidUser(uid, request.resource.data)');
    expect(usersBlock).toContain('request.resource.data.email == authEmail()');
    expect(usersBlock).toContain('request.resource.data.is_active == true');
    expect(usersBlock).toContain('request.resource.data.created_at == request.time');
    expect(usersBlock).toContain('canSelfAssignRole(request.resource.data.role)');

    // Update: immutable uid/email/created_at; only admin updates role/is_active;
    // all 3 bootstrap super-admins cannot be demoted/deactivated; admins cannot self-demote/self-deactivate;
    // active owners can update own name/profile_completed OR self-upgrade role strictly when verified & qualifying.
    expect(usersBlock).toContain("areImmutableFieldsUnchanged(['uid', 'email', 'created_at'])");
    expect(usersBlock).toContain('isAdmin()');
    expect(usersBlock).toContain("'mevohaki@gmail.com'");
    expect(usersBlock).toContain("'rafaely@gmail.com'");
    expect(usersBlock).toContain("'liel245@gmail.com'");
    expect(usersBlock).toContain("request.resource.data.role == 'admin'");
    expect(usersBlock).toMatch(
      /affectedKeys\(\)\.hasOnly\(\[\s*'role',\s*'is_active',\s*'display_name',\s*'first_name',\s*'last_name',\s*'profile_completed',\s*'graduation_year'\s*\]\)/
    );
    expect(usersBlock).toMatch(
      /affectedKeys\(\)\.hasOnly\(\[\s*'display_name',\s*'first_name',\s*'last_name',\s*'profile_completed',\s*'guide_acknowledged',\s*'graduation_year',\s*'fcmTokens',\s*'notificationsEnabled',\s*'lastTokenUpdate',\s*'pwaInstalled',\s*'lastStandaloneOpenAt'\s*\]\)/
    );
    expect(usersBlock).toContain("affectedKeys().hasOnly(['role'])");
    expect(usersBlock).toContain('isBootstrapAdmin() || isPreapprovedAdmin()');
    expect(usersBlock).toContain("resource.data.role in ['student', 'duty']");
    expect(usersBlock).toContain('isPreapprovedTeacher()');
    expect(usersBlock).toContain('isPreapprovedDuty()');
    expect(usersBlock).toMatch(/allow delete:\s*if\s*false;/);
  });

  it('enforces aquariums/{aquariumId} RBAC across Admin, Teacher, Lead Student, Group Member, and Unassigned Student', () => {
    const aqBlock = extractBlock(rulesText, 'match /aquariums/{aquariumId}');
    const validAqFn = extractBlock(rulesText, 'function isValidAquarium(aquariumId, data)');
    const transitionFn = extractBlock(rulesText, 'function isValidAquariumStatusTransition()');

    // Optional location field bounded to 100 chars and editable by group members
    expect(validAqFn).toContain("'location'");
    expect(validAqFn).toContain("(!('location' in data) || isBoundedString(data.location, 100))");
    expect(aqBlock).toContain("'location'");

    // Optional supervising teachers list (0..10 valid UIDs)
    const validTeacherListFn = extractBlock(rulesText, 'function isValidTeacherIdList(arr)');
    expect(validTeacherListFn).toContain('arr.size() <= 10');
    expect(validAqFn).toContain("'teacher_ids'");
    expect(validAqFn).toContain("(!('teacher_ids' in data) || isValidTeacherIdList(data.teacher_ids))");
    expect(stripComments(aqBlock)).not.toMatch(/affectedKeys\(\)\.hasOnly\(\[[\s\S]*?'teacher_ids'/);

    // Optional needs_holiday_care boolean field for duty role visibility + optional cleaning_days schedule
    expect(validAqFn).toContain("'needs_holiday_care'");
    expect(validAqFn).toContain("(!('needs_holiday_care' in data) || data.needs_holiday_care is bool)");
    expect(validAqFn).toContain("'cleaning_days'");
    expect(validAqFn).toContain("(!('cleaning_days' in data) || isValidScheduleDays(data.cleaning_days))");
    expect(aqBlock).toContain("'cleaning_days'");
    expect(aqBlock).toContain('isDuty()');

    // Optional feeding_plan validated (<= 15 items, food <= 120, amount <= 80) and immutable for Lead Student & Group Members
    const validFeedingPlanFn = extractBlock(rulesText, 'function isValidFeedingPlan(arr)');
    const validFeedingItemFn = extractBlock(rulesText, 'function isValidFeedingPlanItem(item)');
    expect(validFeedingPlanFn).toContain('arr.size() <= 15');
    expect(validFeedingItemFn).toContain("item.keys().hasOnly(['food', 'amount'])");
    expect(validFeedingItemFn).toContain('isNonEmptyString(item.food, 120)');
    expect(validFeedingItemFn).toContain('isNonEmptyString(item.amount, 80)');
    expect(validAqFn).toContain("'feeding_plan'");
    expect(validAqFn).toContain("(!('feeding_plan' in data) || isValidFeedingPlan(data.feeding_plan))");
    expect(aqBlock).toContain(
      "areImmutableFieldsUnchanged(['id', 'created_at', 'lead_student_id', 'feeding_plan', 'daily_feedings_count', 'requires_temp_check', 'temp_min_c', 'temp_max_c', 'qr_email_sent_at'])"
    );
    expect(stripComments(aqBlock)).not.toMatch(/affectedKeys\(\)\.hasOnly\(\[[^\]]*'feeding_plan'/);

    // Optional target temperature bounds (temp_min_c, temp_max_c in -10..60 °C, min <= max), Teacher/Admin-only
    expect(validAqFn).toContain("'temp_min_c'");
    expect(validAqFn).toContain("'temp_max_c'");
    expect(validAqFn).toContain('data.temp_min_c >= -10');
    expect(validAqFn).toContain('data.temp_min_c <= 60');
    expect(validAqFn).toContain('data.temp_max_c >= -10');
    expect(validAqFn).toContain('data.temp_max_c <= 60');
    expect(validAqFn).toContain('data.temp_min_c <= data.temp_max_c');
    expect(aqBlock).toContain("request.resource.data.temp_min_c == null");
    expect(aqBlock).toContain("request.resource.data.temp_max_c == null");
    expect(stripComments(aqBlock)).not.toMatch(/affectedKeys\(\)\.hasOnly\(\[[^\]]*'temp_min_c'/);
    expect(stripComments(aqBlock)).not.toMatch(/affectedKeys\(\)\.hasOnly\(\[[^\]]*'temp_max_c'/);

    // Mandatory square photo on create (O(1) prefix slicing via isValidPhotoDataUrl — never RE2 .matches on large base64),
    // Admin-only daily_feedings_count (1..5), and server-only qr_email_sent_at
    const validPhotoFn = extractBlock(rulesText, 'function isValidPhotoDataUrl(val)');
    expect(validPhotoFn).toContain('val.size() <= 280000');
    expect(validPhotoFn).toContain("val[0:23] == 'data:image/jpeg;base64,'");
    expect(validPhotoFn).toContain("val[0:22] == 'data:image/png;base64,'");
    expect(validPhotoFn).toContain("val[0:23] == 'data:image/webp;base64,'");
    expect(validPhotoFn).not.toContain('.matches(');

    expect(validAqFn).toContain("'photo_data_url'");
    expect(validAqFn).toContain('isValidPhotoDataUrl(data.photo_data_url)');
    expect(validAqFn).toContain("'daily_feedings_count'");
    expect(validAqFn).toContain('data.daily_feedings_count is int');
    expect(validAqFn).toContain('data.daily_feedings_count >= 1');
    expect(validAqFn).toContain('data.daily_feedings_count <= 5');
    expect(validAqFn).toContain("'qr_email_sent_at'");
    expect(validAqFn).toContain('data.qr_email_sent_at is timestamp');
    expect(aqBlock).toContain("'photo_data_url' in request.resource.data");
    expect(aqBlock).toContain('request.resource.data.daily_feedings_count == 1');
    expect(aqBlock).toContain("!('qr_email_sent_at' in request.resource.data)");
    expect(aqBlock).toContain("areImmutableFieldsUnchanged(['id', 'created_at', 'qr_email_sent_at'])");
    expect(aqBlock).toContain(
      "areImmutableFieldsUnchanged(['id', 'created_at', 'daily_feedings_count', 'qr_email_sent_at'])"
    );
    expect(stripComments(aqBlock)).not.toMatch(/affectedKeys\(\)\.hasOnly\(\[[^\]]*'daily_feedings_count'/);
    expect(stripComments(aqBlock)).not.toMatch(/affectedKeys\(\)\.hasOnly\(\[[^\]]*'requires_temp_check'/);
    // Dedicated one-time qr_email_sent_at stamp branch (unset/null -> request.time)
    expect(aqBlock).toContain(
      "(!('qr_email_sent_at' in resource.data) || resource.data.qr_email_sent_at == null)"
    );
    expect(aqBlock).toContain("affectedKeys().hasOnly(['qr_email_sent_at'])");
    expect(aqBlock).toContain('request.resource.data.qr_email_sent_at == request.time');

    // Read respects admin/teacher, studentsCanViewAll, or membership
    expect(aqBlock).toContain('isAdminOrTeacher()');
    expect(aqBlock).toContain('studentsCanViewAll()');
    expect(aqBlock).toContain('isAquariumMemberData(resource.data)');

    // Create requires valid schema, active status, closed_at == null, server created_at, student creator is lead
    expect(aqBlock).toContain('isValidAquarium(aquariumId, request.resource.data)');
    expect(aqBlock).toContain("request.resource.data.status == 'active'");
    expect(aqBlock).toContain('request.resource.data.closed_at == null');
    expect(aqBlock).toContain('request.resource.data.created_at == request.time');
    expect(aqBlock).toContain('request.resource.data.lead_student_id == request.auth.uid');

    // Update enforces status transitions & closed_at server time, plus per-role policies
    expect(aqBlock).toContain('isValidAquariumStatusTransition()');
    expect(transitionFn).toContain("resource.data.status == 'active'");
    expect(transitionFn).toContain("request.resource.data.status == 'closed'");
    expect(transitionFn).toContain('request.resource.data.closed_at == request.time');
    expect(transitionFn).toContain("request.resource.data.status == 'active'");

    expect(aqBlock).toContain('isTeacher()');
    expect(aqBlock).toContain('isAquariumLeadData(resource.data)');
    expect(aqBlock).toContain('leadStudentCanRemoveMembers()');
    expect(aqBlock).toContain(
      'request.resource.data.member_ids.hasAll(resource.data.member_ids)'
    );
    expect(aqBlock).toContain('groupMembersCanEdit()');
    expect(aqBlock).toContain('!isAquariumLeadData(resource.data)');
    // Non-lead group member cannot touch status, closed_at, lead_student_id, member_ids, or requires_temp_check
    const groupMemberBranch = stripComments(aqBlock).slice(
      stripComments(aqBlock).indexOf('groupMembersCanEdit()')
    );
    expect(groupMemberBranch).not.toMatch(/affectedKeys\(\)\.hasOnly\(\[[^\]]*'status'/);

    // Only Admin can delete aquariums
    expect(aqBlock).toMatch(/allow delete:\s*if\s*isAdmin\(\);/);
  });

  it('enforces care_logs/{logId} active-aquarium member-only creation, deterministic ID safety, and admin-only audit edits/deletes', () => {
    const careBlock = extractBlock(rulesText, 'match /care_logs/{logId}');
    const activeAuthFn = extractBlock(
      rulesText,
      'function isActiveAquariumAuthorized(aquariumId)'
    );
    const idFn = extractBlock(rulesText, 'function isValidCareLogId(logId, data)');

    // Allows tx.get on non-existent deterministic daily doc ID (resource == null) for double-feed protection
    expect(careBlock).toContain('resource == null');
    expect(careBlock).toContain('isAquariumMemberById(resource.data.aquarium_id)');

    // Create enforces active aquarium, authorized member/teacher/admin, deterministic/valid ID,
    // server timestamp, display name match, and no updated_at on create
    expect(careBlock).toContain('isValidCareLog(logId, request.resource.data)');
    expect(careBlock).toContain('isValidCareLogId(logId, request.resource.data)');
    expect(idFn).toContain("data.aquarium_id + '__' + data.date_key");
    expect(idFn).toContain("data.aquarium_id + '__' + data.date_key + '__clean'");
    expect(careBlock).toContain('request.resource.data.user_id == request.auth.uid');
    expect(careBlock).toContain('request.resource.data.performed_at == request.time');
    expect(careBlock).toContain('request.resource.data.updated_by_admin_id == null');
    expect(careBlock).toContain("!('updated_at' in request.resource.data)");
    expect(careBlock).toContain(
      'isActiveAquariumAuthorized(request.resource.data.aquarium_id)'
    );

    expect(activeAuthFn).toContain("status == 'active'");
    expect(activeAuthFn).toContain('isAdminOrTeacher()');
    expect(activeAuthFn).toContain('isAquariumMemberData(');
    expect(activeAuthFn).toContain('isDuty() && isWeekendOrHolidayAquariumData(');

    // Only Admin can edit (stamping updated_by_admin_id + updated_at) or delete care logs
    expect(careBlock).toMatch(/allow update:\s*if\s*isAdmin\(\)/);
    expect(careBlock).toContain('request.resource.data.updated_by_admin_id == request.auth.uid');
    expect(careBlock).toContain('request.resource.data.updated_at == request.time');
    expect(careBlock).toMatch(/allow delete:\s*if\s*isAdmin\(\);/);
  });

  it('enforces independent issue_reports/{issueId} creation and Teacher/Admin resolution', () => {
    const issuesBlock = extractBlock(rulesText, 'match /issue_reports/{issueId}');
    const validIssueFn = extractBlock(
      rulesText,
      'function isValidIssueReport(issueId, data)'
    );

    // Create completely decoupled from care_logs and schedule_days
    expect(issuesBlock).toContain('isValidIssueReport(issueId, request.resource.data)');
    expect(issuesBlock).toContain('request.resource.data.reported_by_user_id == request.auth.uid');
    expect(issuesBlock).toContain('request.resource.data.reported_at == request.time');
    expect(issuesBlock).toContain("request.resource.data.status == 'open'");
    expect(issuesBlock).toContain(
      'isActiveAquariumAuthorized(request.resource.data.aquarium_id)'
    );
    expect(stripComments(issuesBlock)).not.toContain('care_logs');

    // Photo attachment validation (O(1) isValidPhotoDataUrl) & immutability on update + server-only email_notified_at
    expect(validIssueFn).toContain("'photo_data_url'");
    expect(validIssueFn).toContain('isValidPhotoDataUrl(data.photo_data_url)');
    expect(validIssueFn).not.toContain('photo_data_url.matches(');
    expect(validIssueFn).toContain("'email_notified_at'");
    expect(validIssueFn).toContain('data.email_notified_at is timestamp');
    expect(issuesBlock).toContain("'photo_data_url'");
    expect(issuesBlock).toContain("!('email_notified_at' in request.resource.data)");
    expect(issuesBlock).toContain("'email_notified_at'");

    // Only Admin or Teacher can update status (open / in_progress / resolved) and resolution metadata,
    // plus a dedicated one-time email_notified_at stamp branch (unset/null -> request.time)
    expect(issuesBlock).toContain('allow update: if isValidIssueReport(issueId, request.resource.data)');
    expect(issuesBlock).toContain('isAdminOrTeacher()');
    expect(issuesBlock).toContain(
      "(!('email_notified_at' in resource.data) || resource.data.email_notified_at == null)"
    );
    expect(issuesBlock).toContain("affectedKeys().hasOnly(['email_notified_at'])");
    expect(issuesBlock).toContain('request.resource.data.email_notified_at == request.time');
    expect(validIssueFn).toContain("data.status in ['open', 'in_progress', 'resolved']");
    expect(issuesBlock).toContain('request.resource.data.resolved_by_user_id == request.auth.uid');
    expect(issuesBlock).toContain('request.resource.data.resolved_at == request.time');
    expect(issuesBlock).toMatch(/allow delete:\s*if\s*isAdmin\(\);/);
  });

  it('protects system_settings/default as authenticated readable, admin-only validated writable, non-deletable', () => {
    const settingsBlock = extractBlock(rulesText, 'match /system_settings/{docId}');
    const validSettingsFn = extractBlock(rulesText, 'function isValidSystemSettings(data)');

    expect(settingsBlock).toContain("allow read: if isAuthenticated() && docId == 'default';");
    expect(settingsBlock).toContain('allow create, update: if isAdmin()');
    expect(settingsBlock).toContain("docId == 'default'");
    expect(settingsBlock).toContain('isValidSystemSettings(request.resource.data)');
    expect(settingsBlock).toMatch(/allow delete:\s*if\s*false;/);
    expect(validSettingsFn).toContain('isValidPreapprovedAdmins(data.preapproved_admins)');
    expect(validSettingsFn).toContain('isValidPreapprovedNonAdminList(data.preapproved_teachers)');
    expect(validSettingsFn).toContain("'preapproved_duty'");
    expect(validSettingsFn).toContain(
      "(!('preapproved_duty' in data) || isValidPreapprovedNonAdminList(data.preapproved_duty))"
    );
    expect(validSettingsFn).toContain("'locations'");
    expect(validSettingsFn).toContain("(!('locations' in data) || isValidPresetList20(data.locations, 0, 100))");
    expect(validSettingsFn).toContain("'instant_email_webhook_url'");
    expect(validSettingsFn).toContain("https://script.google.com/macros/");
  });

  it('enforces push_queue/{notifId} admin-only reads, active-user validated enqueueing, and server-only updates/deletes', () => {
    const queueBlock = extractBlock(rulesText, 'match /push_queue/{notifId}');
    const validQueueFn = extractBlock(
      rulesText,
      'function isValidPushQueueItem(notifId, data)'
    );

    expect(queueBlock).toMatch(/allow read:\s*if\s*isAdmin\(\);/);
    expect(queueBlock).toContain('isActiveUser()');
    expect(queueBlock).toContain('isValidPushQueueItem(notifId, request.resource.data)');
    expect(queueBlock).toContain('request.resource.data.created_by_uid == request.auth.uid');
    expect(queueBlock).toContain('request.resource.data.created_at == request.time');
    expect(queueBlock).toContain('request.resource.data.sent_at == null');
    expect(queueBlock).toMatch(/allow update, delete:\s*if\s*false;/);

    expect(validQueueFn).toContain('isValidPushUrl(data.url)');
    expect(validQueueFn).toContain("'task_assigned'");
    expect(validQueueFn).toContain("'issue_alert'");
    expect(validQueueFn).toContain("'temp_alert'");
    expect(validQueueFn).toContain("'daily_reminder'");
    expect(validQueueFn).toContain("'new_aquarium'");
  });

  it('defines composite Firestore indexes covering aquarium_id + date_key and ordering queries', () => {
    const hasAqDate = indexesJson.indexes.some(
      (idx) =>
        idx.collectionGroup === 'care_logs' &&
        idx.fields.map((f) => f.fieldPath).join(',') === 'aquarium_id,date_key'
    );
    expect(hasAqDate).toBe(true);
    expect(indexesJson.indexes.length).toBeGreaterThanOrEqual(4);
  });
});
