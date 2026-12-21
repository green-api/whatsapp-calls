import { FC, useState } from 'react';

import { SmartToy, SupportAgent } from '@mui/icons-material';
import { Avatar, Layout, Popover } from 'antd';
import { Link } from 'react-router-dom';

import AssistantPanel from './assistant-panel';
import Logo from './logo';
import ProfileInfo from 'components/profile-info';
import { useAppSelector } from 'hooks/redux';
import { Routes } from 'router/routes';
import { useGetWaSettingsQuery } from 'services/endpoints';
import { selectAuth, selectCredentials } from 'store/slices/user-slice';
import 'styles/components/header.css';

const Header: FC = () => {
  const credentials = useAppSelector(selectCredentials);
  const isAuth = useAppSelector(selectAuth);

  const [open, setOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);

  const { data } = useGetWaSettingsQuery(credentials, { skip: !isAuth || !credentials.idInstance });

  return (
    <Layout.Header className="header">
      <Logo />

      {isAuth && (
        <>
          <Link
            className="header__assistant header__desk"
            to={Routes.DESK}
            aria-label="Call center"
            title="Call center"
          >
            <SupportAgent sx={{ fontSize: 24 }} />
          </Link>
          <button
            className="header__assistant"
            aria-label="Voice assistant"
            title="Voice assistant"
            type="button"
            onClick={() => setAssistantOpen(true)}
          >
            <SmartToy sx={{ fontSize: 24 }} />
          </button>
          <AssistantPanel open={assistantOpen} onClose={() => setAssistantOpen(false)} />
        </>
      )}

      {isAuth && (
        <Popover
          open={open}
          onOpenChange={setOpen}
          trigger="click"
          placement="bottomRight"
          arrow={false}
          content={<ProfileInfo onDone={() => setOpen(false)} />}
        >
          <button className="header__profile" aria-label="Profile" type="button">
            <Avatar src={data?.avatar} size={36}>
              {data?.phone?.slice(-2)}
            </Avatar>
          </button>
        </Popover>
      )}
    </Layout.Header>
  );
};

export default Header;
