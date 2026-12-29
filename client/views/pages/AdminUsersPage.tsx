// `/admin/users`: the user manager — the list on the left, the selected user on the right, or
// over the whole screen of a phone.
// The selection is the `user` search parameter, so a reload or a shared link keeps it;
// `user=new` is the Add user form (a Meteor id is never three letters).
import { useEffect, useState } from 'react';
import { useSubscribe, useTracker } from 'meteor/react-meteor-data';
import { isEmailAvailable } from '../../../both/methods/accounts.ts';
import { useMediaQuery } from '../../helper/useMediaQuery.ts';
import { AdminUsers } from '../admin/AdminUsers.ts';
import { AddUserForm } from '../admin/AddUserForm.tsx';
import { DetailPanel } from '../admin/DetailPanel.tsx';
import { useAdminAccountIds } from '../admin/useAdminAccountIds.ts';
import { useSelection } from '../admin/useSelection.ts';
import { UserDetail } from '../admin/UserDetail.tsx';
import { UserList } from '../admin/UserList.tsx';
import { Panel } from '../layout/Panel.tsx';

const NEW = 'new';

export function AdminUsersPage() {
  const isLoading = useSubscribe('adminUsers');
  const phone = !useMediaQuery('(width >= 48rem)');
  const { selectedId, select, clear } = useSelection('user', phone);
  const [adminIds, refreshAdminIds] = useAdminAccountIds();
  const [mailAvailable, setMailAvailable] = useState(false);
  const adding = selectedId === NEW;
  const selected = useTracker(
    () => (selectedId ? AdminUsers.findOne(selectedId) : undefined),
    [selectedId]
  );
  const myId = useTracker(() => Meteor.userId());

  useEffect(() => {
    let current = true;
    isEmailAvailable().then(
      (available) => current && setMailAvailable(available),
      () => current && setMailAvailable(false)
    );
    return () => {
      current = false;
    };
  }, []);

  return (
    <div className="cols">
      <Panel>
        <UserList
          adminIds={adminIds}
          loading={isLoading()}
          selectedId={selectedId}
          onSelect={select}
          onAdd={() => select(NEW)}
        />
      </Panel>
      <DetailPanel
        phone={phone}
        title="Users"
        kind="user"
        selectedId={selectedId}
        loading={isLoading()}
        onClose={clear}
      >
        {adding ? (
          <AddUserForm
            mailAvailable={mailAvailable}
            onCreated={(userId) => {
              // The address may be one ADMIN_EMAILS lists.
              refreshAdminIds();
              select(userId);
            }}
            onCancel={clear}
          />
        ) : selected ? (
          <UserDetail
            // A fresh form for each user, so one user's typing never shows on another.
            key={selected._id}
            user={selected}
            isAdmin={adminIds.includes(selected._id)}
            isSelf={selected._id === myId}
            mailAvailable={mailAvailable}
            onChanged={refreshAdminIds}
            onDeleted={clear}
          />
        ) : null}
      </DetailPanel>
    </div>
  );
}
